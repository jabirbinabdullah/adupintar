import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { z } from 'zod'

const createSchema = z.object({
  name: z.string().min(1).max(100),
  type: z.enum(['WAJIB', 'REBUTAN', 'LEMPARAN', 'CHALLENGE']).default('WAJIB'),
  description: z.string().max(300).optional().nullable(),
  timePerQuestion: z.number().int().min(5).max(300).default(30),
  pointsCorrect: z.number().int().default(10),
  pointsWrong: z.number().int().default(0),
  pointsPass: z.number().int().default(5),
})

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  // GET — daftar tahap dalam paket
  if (req.method === 'GET') {
    const stages = await prisma.quizStage.findMany({
      where: { quizId: id },
      orderBy: { order: 'asc' },
      include: {
        questions: {
          orderBy: { order: 'asc' },
          include: { question: { include: { category: true } } },
        },
        _count: { select: { questions: true } },
      },
    })
    return res.status(200).json({ data: stages })
  }

  // POST — tambah tahap baru
  if (req.method === 'POST') {
    const parsed = createSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

    // Pastikan quiz milik user ini (admin bisa akses semua)
    const quiz = await prisma.quiz.findUnique({ where: { id } })
    if (!quiz) return res.status(404).json({ error: 'Paket kuis tidak ditemukan' })

    const maxOrder = await prisma.quizStage.aggregate({
      where: { quizId: id },
      _max: { order: true },
    })
    const nextOrder = (maxOrder._max.order ?? 0) + 1

    const stage = await prisma.quizStage.create({
      data: { ...parsed.data, quizId: id, order: nextOrder },
      include: { _count: { select: { questions: true } } },
    })
    return res.status(201).json({ data: stage })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
