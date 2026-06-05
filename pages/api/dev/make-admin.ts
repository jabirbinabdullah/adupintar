import type { NextApiRequest, NextApiResponse } from 'next'
import prisma from '@/lib/prisma'
import { validateLegacy as validate } from '@/lib/validate'
import { makeAdminSchema } from '@/lib/schemas'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (process.env.NODE_ENV !== 'development') {
    return res.status(404).json({ error: 'Not found' })
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const body = validate(makeAdminSchema, req.body, res)
  if (!body) return

  try {
    const user = await prisma.user.update({
      where: { email: body.email },
      data: { role: 'ADMIN' },
      select: { name: true, email: true, role: true },
    })
    res.status(200).json({ data: user })
  } catch (error) {
    console.error('Make admin error:', error)
    res.status(500).json({ error: 'User tidak ditemukan atau terjadi kesalahan' })
  }
}

