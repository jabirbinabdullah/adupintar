import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { getDuelTurnUserId } from '@/lib/duel'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { duelId } = req.query
  if (typeof duelId !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const duel = await prisma.duel.findUnique({
    where: { id: duelId },
    include: {
      quiz: { select: { name: true } },
      challenger: { select: { id: true, name: true } },
      opponent: { select: { id: true, name: true } },
      attempts: { select: { userId: true, status: true, score: true } },
    },
  })
  if (!duel) return res.status(404).json({ error: 'Duel tidak ditemukan' })
  if (session.user.id !== duel.challengerId && session.user.id !== duel.opponentId) {
    return res.status(403).json({ error: 'Akses ditolak' })
  }

  const challengerAttempt = duel.attempts.find((a) => a.userId === duel.challengerId) ?? null
  const opponentAttempt = duel.attempts.find((a) => a.userId === duel.opponentId) ?? null

  return res.status(200).json({
    data: {
      id: duel.id,
      status: duel.status,
      quizName: duel.quiz.name,
      challenger: duel.challenger,
      opponent: duel.opponent,
      winnerId: duel.winnerId,
      turnUserId: getDuelTurnUserId(duel, duel.attempts),
      challengerAttempt,
      opponentAttempt,
    },
  })
}
