import { NextResponse } from 'next/server'
import { hash } from 'bcryptjs'
import prisma from '@/lib/prisma'
import { validate } from '@/lib/validate'
import { registerSchema } from '@/lib/schemas'
import { rateLimit } from '@/lib/rateLimit'

export async function POST(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0] ?? 'unknown'
  const rl = await rateLimit(`register:${ip}`, 5, 60)
  if (!rl.success) {
    return NextResponse.json({ error: 'Terlalu banyak percobaan. Coba lagi dalam 1 menit.' }, { status: 429 })
  }

  const body = await req.json().catch(() => ({}))

  const validated = validate(registerSchema, body)
  if (!validated.success) {
    return NextResponse.json(
      { error: 'Validasi gagal', errors: validated.errors },
      { status: 400 }
    )
  }

  try {
    const existing = await prisma.user.findUnique({ where: { email: validated.data.email } })
    if (existing) {
      return NextResponse.json({ error: 'Email sudah terdaftar' }, { status: 409 })
    }

    const hashedPassword = await hash(validated.data.password, 12)
    const user = await prisma.user.create({
      data: { email: validated.data.email, name: validated.data.name, password: hashedPassword },
      select: { id: true, email: true, name: true },
    })

    return NextResponse.json({ data: user }, { status: 201 })
  } catch (error) {
    console.error('Register error:', error)
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 })
  }
}
