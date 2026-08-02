import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { createAssessmentSchema } from '@/lib/schemas'
import type { AssessmentStatus, AssessmentType } from '@prisma/client'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  if (req.method === 'GET') {
    const { status, type } = req.query
    const assessments = await prisma.assessment.findMany({
      where: {
        status: typeof status === 'string' ? (status as AssessmentStatus) : undefined,
        type: typeof type === 'string' ? (type as AssessmentType) : undefined,
      },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { questions: true, attempts: true } },
        targets: { include: { kelas: { select: { id: true, name: true, nickname: true } } } },
      },
    })
    return res.status(200).json({ data: assessments })
  }

  if (req.method === 'POST') {
    const parsed = createAssessmentSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

    const assessment = await prisma.assessment.create({
      data: { ...parsed.data, createdById: session.user.id },
    })
    return res.status(201).json({ data: assessment })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
