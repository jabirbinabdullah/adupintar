import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { kelasId: true },
  })

  const assessment = await prisma.assessment.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      description: true,
      type: true,
      status: true,
      windowStart: true,
      windowEnd: true,
      durationMinutes: true,
      blockCopyPaste: true,
      detectTabSwitch: true,
      targets: { select: { kelasId: true } },
      _count: { select: { questions: true } },
      attempts: {
        where: { userId: session.user.id },
        select: { id: true, status: true, score: true },
      },
    },
  })
  if (!assessment) return res.status(404).json({ error: 'Ujian tidak ditemukan' })

  const isTargeted = assessment.targets.some((t) => t.kelasId === user?.kelasId)
  if (assessment.status !== 'PUBLISHED' || !isTargeted) {
    return res.status(404).json({ error: 'Ujian tidak ditemukan' })
  }

  return res.status(200).json({
    data: {
      id: assessment.id,
      title: assessment.title,
      description: assessment.description,
      type: assessment.type,
      status: assessment.status,
      windowStart: assessment.windowStart,
      windowEnd: assessment.windowEnd,
      durationMinutes: assessment.durationMinutes,
      blockCopyPaste: assessment.blockCopyPaste,
      detectTabSwitch: assessment.detectTabSwitch,
      questionCount: assessment._count.questions,
      myAttempt: assessment.attempts[0] ?? null,
    },
  })
}
