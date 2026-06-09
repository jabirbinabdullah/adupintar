import type { NextApiRequest, NextApiResponse } from 'next'
import { hash } from 'bcryptjs'
import prisma from '@/lib/prisma'
import { validateLegacy } from '@/lib/validate'
import { registerSchema } from '@/lib/schemas'
import { rateLimit, rateLimitKey } from '@/lib/rateLimit'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const rl = await rateLimit(rateLimitKey(req, 'register'), 5, 60)
  if (!rl.success) {
    return res.status(429).json({ error: 'Terlalu banyak percobaan. Coba lagi dalam 1 menit.' })
  }

  const body = validateLegacy(registerSchema, req.body, res)
  if (!body) return

  try {
    const existing = await prisma.user.findUnique({ where: { email: body.email } })
    if (existing) {
      return res.status(409).json({ error: 'Email sudah terdaftar' })
    }

    const hashedPassword = await hash(body.password, 12)
    const user = await prisma.user.create({
      data: { email: body.email, name: body.name, password: hashedPassword },
      select: { id: true, email: true, name: true },
    })

    return res.status(201).json({ data: user })
  } catch (error) {
    console.error('Register error:', error)
    return res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
