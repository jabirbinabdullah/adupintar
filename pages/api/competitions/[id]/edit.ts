import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { canManageCompetition, isQuizAllowedForTeam } from '@/lib/competitionAccess'
import { validateLegacy as validate } from '@/lib/validate'
import { updateCompetitionSchema } from '@/lib/schemas'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PATCH') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })
  if (!(await canManageCompetition(session.user, id))) {
    return res.status(403).json({ error: 'Akses ditolak' })
  }

  const competition = await prisma.competition.findUnique({ where: { id } })
  if (!competition) return res.status(404).json({ error: 'Kompetisi tidak ditemukan' })
  if (competition.status === 'FINISHED') {
    return res.status(400).json({ error: 'Kompetisi yang sudah selesai tidak dapat diedit' })
  }

  const body = validate(updateCompetitionSchema, req.body, res)
  if (!body) return

  // Paket kuis yang sudah terpasang boleh dikirim ulang apa adanya; yang baru
  // dipilih ketua tim harus paket publik.
  if (
    session.user.role !== 'ADMIN' &&
    body.quizId &&
    body.quizId !== competition.quizId &&
    !(await isQuizAllowedForTeam(body.quizId))
  ) {
    return res.status(400).json({ error: 'Paket kuis tidak tersedia' })
  }

  try {
    const updated = await prisma.competition.update({
      where: { id },
      data: {
        ...(body.name !== undefined && { name: body.name }),
        ...(body.description !== undefined && { description: body.description ?? null }),
        ...(body.quizId !== undefined && { quizId: body.quizId ?? null }),
        ...(body.timePerQuestion !== undefined &&
          body.timePerQuestion !== null && { timePerQuestion: body.timePerQuestion }),
      },
    })
    res.status(200).json({ data: updated })
  } catch (error) {
    console.error('Edit competition error:', error)
    res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
