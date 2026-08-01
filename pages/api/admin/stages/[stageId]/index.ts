import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { z } from 'zod'

const updateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  type: z.enum(['WAJIB', 'REBUTAN', 'LEMPARAN', 'CHALLENGE']).optional(),
  description: z.string().max(300).optional().nullable(),
  timePerQuestion: z.number().int().min(5).max(300).optional(),
  pointsCorrect: z.number().int().optional(),
  pointsWrong: z.number().int().optional(),
  pointsPass: z.number().int().optional(),
})

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { stageId } = req.query
  if (typeof stageId !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method === 'PATCH') {
    const parsed = updateSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

    const stage = await prisma.quizStage.update({
      where: { id: stageId },
      data: parsed.data,
    })
    return res.status(200).json({ data: stage })
  }

  if (req.method === 'DELETE') {
    const stage = await prisma.quizStage.findUnique({ where: { id: stageId } })
    if (!stage) return res.status(404).json({ error: 'Tahap tidak ditemukan' })

    await prisma.quizStage.delete({ where: { id: stageId } })

    // Re-urut tahap yang tersisa
    const remaining = await prisma.quizStage.findMany({
      where: { quizId: stage.quizId },
      orderBy: { order: 'asc' },
    })
    await prisma.$transaction(
      remaining.map((s, idx) =>
        prisma.quizStage.update({ where: { id: s.id }, data: { order: idx + 1 } })
      )
    )

    return res.status(200).json({ data: { message: 'Tahap dihapus' } })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
