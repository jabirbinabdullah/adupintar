import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import {
  attemptNeedsManualGrading,
  buildAttemptQuestionsForClient,
  computeAssessmentMaxScore,
  loadAttemptEnforceExpiry,
} from '@/lib/assessment'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { attemptId } = req.query
  if (typeof attemptId !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const attempt = await loadAttemptEnforceExpiry(attemptId)
  if (!attempt) return res.status(404).json({ error: 'Attempt tidak ditemukan' })
  if (attempt.userId !== session.user.id) return res.status(403).json({ error: 'Akses ditolak' })

  const [assessment, answers, maxScore, needsManualGrading] = await Promise.all([
    prisma.assessment.findUniqueOrThrow({
      where: { id: attempt.assessmentId },
      include: {
        questions: { orderBy: { order: 'asc' }, include: { question: true } },
      },
    }),
    prisma.assessmentAnswer.findMany({
      where: { attemptId },
      select: { questionId: true, answer: true, isCorrect: true, pointsAwarded: true },
    }),
    computeAssessmentMaxScore(attempt.assessmentId),
    attemptNeedsManualGrading(attemptId),
  ])

  const questions = buildAttemptQuestionsForClient(attemptId, assessment, assessment.questions)

  return res.status(200).json({
    data: {
      attempt: {
        id: attempt.id,
        status: attempt.status,
        startedAt: attempt.startedAt,
        expiresAt: attempt.expiresAt,
        submittedAt: attempt.submittedAt,
        score: attempt.score,
        maxScore,
        needsManualGrading,
      },
      assessment: {
        id: assessment.id,
        title: assessment.title,
        blockCopyPaste: assessment.blockCopyPaste,
        detectTabSwitch: assessment.detectTabSwitch,
      },
      questions,
      answers,
    },
  })
}
