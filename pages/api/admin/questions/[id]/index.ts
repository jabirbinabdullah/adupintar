import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { z } from 'zod'

const updateSchema = z.object({
  content: z.string().min(5).max(1000).optional(),
  type: z.enum(['MULTIPLE_CHOICE', 'TRUE_FALSE']).optional(),
  options: z.array(z.string().min(1)).min(2).max(4).optional().nullable(),
  correctAnswer: z.string().optional(),
  explanation: z.string().max(500).optional().nullable(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
  points: z.number().int().min(1).max(10).optional(),
  categoryId: z.string().optional(),
  tags: z.array(z.string()).optional(),
  archived: z.boolean().optional(),
})

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method === 'GET') {
    const q = await prisma.question.findUnique({ where: { id }, include: { category: true } })
    if (!q) return res.status(404).json({ error: 'Soal tidak ditemukan' })
    return res.status(200).json({ data: q })
  }

  if (req.method === 'PATCH') {
    const parsed = updateSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })
    const data = parsed.data

    const question = await prisma.question.update({
      where: { id },
      data: {
        ...(data.content !== undefined && { content: data.content }),
        ...(data.type !== undefined && { type: data.type }),
        ...(data.options !== undefined && { options: data.options ?? undefined }),
        ...(data.correctAnswer !== undefined && { correctAnswer: data.correctAnswer }),
        ...(data.explanation !== undefined && { explanation: data.explanation ?? null }),
        ...(data.difficulty !== undefined && { difficulty: data.difficulty }),
        ...(data.points !== undefined && { points: data.points }),
        ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
        ...(data.tags !== undefined && { tags: data.tags }),
        ...(data.archived !== undefined && { archived: data.archived }),
      },
      include: { category: true },
    })
    return res.status(200).json({ data: question })
  }

  if (req.method === 'DELETE') {
    // Soft delete — arsipkan
    const question = await prisma.question.update({ where: { id }, data: { archived: true } })
    return res.status(200).json({ data: question })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
