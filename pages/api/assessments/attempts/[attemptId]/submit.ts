import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import {
  attemptNeedsManualGrading,
  computeAssessmentMaxScore,
  gradeAndFinalizeAttempt,
  loadAttemptEnforceExpiry,
} from '@/lib/assessment'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { attemptId } = req.query
  if (typeof attemptId !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const attempt = await loadAttemptEnforceExpiry(attemptId)
  if (!attempt) return res.status(404).json({ error: 'Attempt tidak ditemukan' })
  if (attempt.userId !== session.user.id) return res.status(403).json({ error: 'Akses ditolak' })

  const maxScore = await computeAssessmentMaxScore(attempt.assessmentId)

  // Idempoten: kalau sudah difinalisasi (submit manual sebelumnya, atau baru
  // saja auto-submit karena waktu habis via loadAttemptEnforceExpiry di atas),
  // kembalikan hasil yang sudah ada alih-alih error.
  if (attempt.status !== 'IN_PROGRESS') {
    const needsManualGrading = await attemptNeedsManualGrading(attemptId)
    return res.status(200).json({
      data: { score: attempt.score, status: attempt.status, maxScore, needsManualGrading },
    })
  }

  const score = await prisma.$transaction((tx) =>
    gradeAndFinalizeAttempt(tx, attemptId, 'SUBMITTED')
  )
  const needsManualGrading = await attemptNeedsManualGrading(attemptId)

  return res
    .status(200)
    .json({ data: { score, status: 'SUBMITTED', maxScore, needsManualGrading } })
}
