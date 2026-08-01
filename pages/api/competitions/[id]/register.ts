import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { recordActivity } from '@/lib/activity'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session) {
    return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  }

  const competitionId = String(req.query.id)

  try {
    const user = await prisma.user.findUnique({ where: { id: session.user.id } })
    if (!user) {
      return res.status(401).json({ error: 'User tidak ditemukan' })
    }

    const competition = await prisma.competition.findUnique({ where: { id: competitionId } })
    if (!competition || competition.status !== 'PENDING') {
      return res.status(400).json({ error: 'Kompetisi tidak tersedia untuk pendaftaran' })
    }

    if (competition.type === 'TEAM') {
      if (!user.teamId) {
        return res
          .status(400)
          .json({ error: 'Kompetisi ini untuk tim. Bergabunglah dengan tim terlebih dahulu' })
      }
      const existing = await prisma.registration.findFirst({
        where: { competitionId: competition.id, teamId: user.teamId },
      })
      if (existing) {
        return res.status(409).json({ error: 'Tim Anda sudah terdaftar di kompetisi ini' })
      }
      await prisma.registration.create({
        data: { competitionId: competition.id, teamId: user.teamId },
      })
    } else {
      const existing = await prisma.registration.findFirst({
        where: { competitionId: competition.id, userId: user.id },
      })
      if (existing) {
        return res.status(409).json({ error: 'Anda sudah terdaftar di kompetisi ini' })
      }
      await prisma.registration.create({ data: { competitionId: competition.id, userId: user.id } })
    }

    await recordActivity(
      session.user.id,
      'JOINED_COMPETITION',
      `${user.name} mendaftar ke kompetisi ${competition.name}`,
      competitionId
    )

    res.status(201).json({ data: { message: 'Pendaftaran berhasil' } })
  } catch (error) {
    console.error('Registration error:', error)
    res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
