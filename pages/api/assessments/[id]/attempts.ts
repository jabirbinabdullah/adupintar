import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { buildAttemptQuestionsForClient } from '@/lib/assessment'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { kelasId: true },
  })

  const assessment = await prisma.assessment.findUnique({
    where: { id },
    include: {
      targets: { select: { kelasId: true } },
      questions: {
        orderBy: { order: 'asc' },
        include: { question: true },
      },
    },
  })
  if (!assessment) return res.status(404).json({ error: 'Ujian tidak ditemukan' })

  const isTargeted = assessment.targets.some((t) => t.kelasId === user?.kelasId)
  if (assessment.status !== 'PUBLISHED' || !isTargeted) {
    return res.status(404).json({ error: 'Ujian tidak ditemukan' })
  }

  const now = new Date()
  if (now < assessment.windowStart) {
    return res.status(400).json({ error: 'Ujian belum dibuka' })
  }
  if (now > assessment.windowEnd) {
    return res.status(400).json({ error: 'Jendela waktu ujian sudah berakhir' })
  }

  const existing = await prisma.assessmentAttempt.findUnique({
    where: { assessmentId_userId: { assessmentId: id, userId: session.user.id } },
  })
  if (existing) {
    return res
      .status(409)
      .json({ error: 'Anda sudah memulai ujian ini', data: { id: existing.id } })
  }

  const expiresAt = new Date(now.getTime() + assessment.durationMinutes * 60_000)

  try {
    const attempt = await prisma.$transaction(async (tx) => {
      const created = await tx.assessmentAttempt.create({
        data: {
          assessmentId: id,
          userId: session.user.id,
          expiresAt,
        },
      })
      await tx.assessmentAnswer.createMany({
        data: assessment.questions.map((aq) => ({
          attemptId: created.id,
          questionId: aq.questionId,
        })),
      })
      return created
    })

    const questions = buildAttemptQuestionsForClient(attempt.id, assessment, assessment.questions)

    return res.status(201).json({
      data: { attemptId: attempt.id, expiresAt: attempt.expiresAt, questions },
    })
  } catch {
    return res.status(409).json({ error: 'Anda sudah memulai ujian ini' })
  }
}
