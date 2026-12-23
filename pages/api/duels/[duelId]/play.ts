import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { createOrResumeAttempt, QuizNotFoundError, QuizEmptyError } from '@/lib/quizAttempt'
import { QuestionHeldError } from '@/lib/liveQuestions'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { duelId } = req.query
  if (typeof duelId !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const duel = await prisma.duel.findUnique({ where: { id: duelId } })
  if (!duel) return res.status(404).json({ error: 'Duel tidak ditemukan' })

  const userId = session.user.id
  if (userId !== duel.challengerId && userId !== duel.opponentId) {
    return res.status(403).json({ error: 'Akses ditolak' })
  }
  if (duel.status !== 'ACTIVE') {
    return res.status(400).json({ error: 'Duel ini belum aktif atau sudah selesai' })
  }

  const attempts = await prisma.quizAttempt.findMany({ where: { duelId } })
  const myFinished = attempts.some((a) => a.userId === userId && a.status === 'FINISHED')
  if (myFinished) {
    return res.status(409).json({ error: 'Kamu sudah menyelesaikan giliranmu di duel ini' })
  }

  if (userId === duel.opponentId) {
    const challengerAttempt = attempts.find((a) => a.userId === duel.challengerId)
    if (!challengerAttempt || challengerAttempt.status !== 'FINISHED') {
      return res
        .status(403)
        .json({ error: 'Belum giliranmu — tunggu lawan menyelesaikan duel ini' })
    }
  }

  try {
    const { attempt, resumed } = await createOrResumeAttempt(userId, duel.quizId, duelId)
    return res.status(resumed ? 200 : 201).json({ data: { attemptId: attempt.id, resumed } })
  } catch (err) {
    if (err instanceof QuestionHeldError) return res.status(423).json({ error: err.message })
    if (err instanceof QuizNotFoundError)
      return res.status(404).json({ error: 'Kuis tidak ditemukan' })
    if (err instanceof QuizEmptyError)
      return res.status(400).json({ error: 'Kuis ini belum memiliki soal' })
    throw err
  }
}
