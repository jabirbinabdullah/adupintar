import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { z } from 'zod'

const updateSchema = z.object({
  name: z.string().min(3).max(100).optional(),
  description: z.string().max(300).optional().nullable(),
  shuffleQuestions: z.boolean().optional(),
  shuffleOptions: z.boolean().optional(),
  // Discovery kuis publik (Fase 8.3)
  isPublic: z.boolean().optional(),
  isFlagged: z.boolean().optional(),
  editorsPick: z.boolean().optional(),
})

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method === 'GET') {
    const quiz = await prisma.quiz.findUnique({
      where: { id },
      include: {
        stages: {
          orderBy: { order: 'asc' },
          include: {
            questions: {
              orderBy: { order: 'asc' },
              include: { question: { include: { category: true } } },
            },
          },
        },
      },
    })
    if (!quiz) return res.status(404).json({ error: 'Paket kuis tidak ditemukan' })
    return res.status(200).json({ data: quiz })
  }

  if (req.method === 'PATCH') {
    const parsed = updateSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })
    const quiz = await prisma.quiz.update({ where: { id }, data: parsed.data })
    return res.status(200).json({ data: quiz })
  }

  if (req.method === 'DELETE') {
    const inUse = await prisma.competition.findFirst({ where: { quizId: id } })
    if (inUse)
      return res.status(400).json({
        error: 'Paket kuis sedang digunakan oleh kompetisi. Lepaskan relasi terlebih dahulu.',
      })
    await prisma.quiz.delete({ where: { id } })
    return res.status(200).json({ data: { message: 'Paket kuis berhasil dihapus' } })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
