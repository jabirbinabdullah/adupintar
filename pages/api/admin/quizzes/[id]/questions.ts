import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { z } from 'zod'

const addSchema = z.object({
  questionId: z.string(),
  pointOverride: z.number().int().min(1).max(10).optional().nullable(),
})

const reorderSchema = z.object({
  order: z.array(z.string()),  // array of QuizQuestion IDs in new order
})

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  // POST — tambah soal ke paket
  if (req.method === 'POST') {
    const parsed = addSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

    const { questionId, pointOverride } = parsed.data

    const question = await prisma.question.findFirst({ where: { id: questionId, archived: false } })
    if (!question) return res.status(404).json({ error: 'Soal tidak ditemukan atau sudah diarsipkan' })

    const maxOrder = await prisma.quizQuestion.aggregate({ where: { quizId: id }, _max: { order: true } })
    const nextOrder = (maxOrder._max.order ?? 0) + 1

    try {
      const qq = await prisma.quizQuestion.create({
        data: { quizId: id, questionId, order: nextOrder, pointOverride: pointOverride ?? null },
        include: { question: { include: { category: true } } },
      })
      return res.status(201).json({ data: qq })
    } catch {
      return res.status(400).json({ error: 'Soal sudah ada dalam paket ini' })
    }
  }

  // PATCH — ubah urutan soal
  if (req.method === 'PATCH') {
    const parsed = reorderSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Data urutan tidak valid' })

    await prisma.$transaction(
      parsed.data.order.map((qqId, idx) =>
        prisma.quizQuestion.update({ where: { id: qqId }, data: { order: idx + 1 } })
      )
    )
    return res.status(200).json({ data: { message: 'Urutan disimpan' } })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
