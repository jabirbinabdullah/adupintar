import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { loadAttemptEnforceExpiry } from '@/lib/assessment'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id, attemptId } = req.query
  if (typeof id !== 'string' || typeof attemptId !== 'string') {
    return res.status(400).json({ error: 'ID tidak valid' })
  }

  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const attempt = await loadAttemptEnforceExpiry(attemptId)
  if (!attempt || attempt.assessmentId !== id) {
    return res.status(404).json({ error: 'Attempt tidak ditemukan' })
  }

  const [user, answers, cheatEvents] = await Promise.all([
    prisma.user.findUnique({
      where: { id: attempt.userId },
      select: {
        id: true,
        name: true,
        email: true,
        kelas: { select: { name: true, nickname: true } },
      },
    }),
    prisma.assessmentAnswer.findMany({
      where: { attemptId },
      include: { question: { select: { content: true, options: true, correctAnswer: true } } },
      orderBy: { questionId: 'asc' },
    }),
    prisma.antiCheatEvent.findMany({
      where: { attemptId },
      orderBy: { occurredAt: 'asc' },
    }),
  ])

  const cheatEventCounts = cheatEvents.reduce<Record<string, number>>((acc, e) => {
    acc[e.type] = (acc[e.type] ?? 0) + 1
    return acc
  }, {})

  return res.status(200).json({
    data: { attempt, user, answers, cheatEvents, cheatEventCounts },
  })
}
