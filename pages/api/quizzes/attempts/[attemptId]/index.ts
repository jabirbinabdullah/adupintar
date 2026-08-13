import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { getAttemptQuestions } from '@/lib/quizAttempt'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { attemptId } = req.query
  if (typeof attemptId !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const attempt = await prisma.quizAttempt.findUnique({
    where: { id: attemptId },
    include: { quiz: { select: { name: true } } },
  })
  if (!attempt) return res.status(404).json({ error: 'Attempt tidak ditemukan' })
  if (attempt.userId !== session.user.id) return res.status(403).json({ error: 'Akses ditolak' })

  const totalQuestions = await prisma.quizAttemptAnswer.count({ where: { attemptId } })
  const scoreSoFar = await prisma.quizAttemptAnswer.aggregate({
    where: { attemptId },
    _sum: { pointsAwarded: true },
  })

  let currentQuestion = null
  if (attempt.status === 'IN_PROGRESS') {
    const questions = await getAttemptQuestions(attempt)
    currentQuestion = questions[attempt.currentQuestionIndex] ?? null
  }

  return res.status(200).json({
    data: {
      attempt: {
        id: attempt.id,
        status: attempt.status,
        currentQuestionIndex: attempt.currentQuestionIndex,
        totalQuestions,
        scoreSoFar: scoreSoFar._sum.pointsAwarded ?? 0,
        finalScore: attempt.score,
      },
      quizName: attempt.quiz.name,
      currentQuestion,
    },
  })
}
