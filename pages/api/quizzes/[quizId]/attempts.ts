import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { rateLimit } from '@/lib/rateLimit'
import { createOrResumeAttempt, QuizNotFoundError, QuizEmptyError } from '@/lib/quizAttempt'
import { QuestionHeldError } from '@/lib/liveQuestions'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { quizId } = req.query
  if (typeof quizId !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const rl = await rateLimit(`solo-start:${session.user.id}`, 10, 60)
  if (!rl.success)
    return res.status(429).json({ error: 'Terlalu banyak percobaan, coba lagi nanti' })

  try {
    const { attempt, resumed } = await createOrResumeAttempt(session.user.id, quizId)
    return res.status(resumed ? 200 : 201).json({ data: { attemptId: attempt.id, resumed } })
  } catch (err) {
    if (err instanceof QuestionHeldError) return res.status(423).json({ error: err.message })
    if (err instanceof QuizNotFoundError) {
      return res.status(404).json({ error: 'Kuis tidak ditemukan' })
    }
    if (err instanceof QuizEmptyError) {
      return res.status(400).json({ error: 'Kuis ini belum memiliki soal' })
    }
    throw err
  }
}
