import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { validateLegacy as validate } from '@/lib/validate'
import { createCompetitionSchema } from '@/lib/schemas'
import { isQuizAllowedForTeam } from '@/lib/competitionAccess'
import { createTeamCompetition, QuotaExceededError } from '@/lib/subscription'

// Dua jalur: admin membuat kompetisi platform (tanpa kuota), ketua tim membuat
// kompetisi milik timnya (kena kuota tier gratis).
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session) {
    return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  }

  const body = validate(createCompetitionSchema, req.body, res)
  if (!body) return
  const { asTeam, ...data } = body

  try {
    if (session.user.role === 'ADMIN' && !asTeam) {
      const competition = await prisma.competition.create({ data })
      return res.status(201).json({ data: competition })
    }

    const team = await prisma.team.findUnique({
      where: { leaderId: session.user.id },
      select: { id: true },
    })
    if (!team) {
      return res
        .status(403)
        .json({ error: 'Akses ditolak. Hanya ketua tim yang dapat membuat kompetisi' })
    }
    if (data.quizId && !(await isQuizAllowedForTeam(data.quizId))) {
      return res.status(400).json({ error: 'Paket kuis tidak tersedia' })
    }

    const competition = await createTeamCompetition(team.id, data)
    return res.status(201).json({ data: competition })
  } catch (error) {
    if (error instanceof QuotaExceededError) {
      return res.status(403).json({ error: error.message })
    }
    console.error('Create competition error:', error)
    return res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
