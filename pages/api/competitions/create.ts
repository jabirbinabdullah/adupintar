import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { validateLegacy as validate } from '@/lib/validate'
import { createCompetitionSchema } from '@/lib/schemas'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session) {
    return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  }
  if (session.user.role !== 'ADMIN') {
    return res
      .status(403)
      .json({ error: 'Akses ditolak. Hanya admin yang dapat membuat kompetisi' })
  }

  const body = validate(createCompetitionSchema, req.body, res)
  if (!body) return

  try {
    const competition = await prisma.competition.create({ data: body })
    res.status(201).json({ data: competition })
  } catch (error) {
    console.error('Create competition error:', error)
    res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
