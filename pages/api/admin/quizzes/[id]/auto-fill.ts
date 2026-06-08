import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { z } from 'zod'

const schema = z.object({
  rules: z.array(z.object({
    categoryId: z.string().optional(),
    difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
    count: z.number().int().min(1).max(50),
  })).min(1),
})

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

  // Ambil ID soal yang sudah ada di paket (hindari duplikat)
  const existing = await prisma.quizQuestion.findMany({ where: { quizId: id }, select: { questionId: true } })
  const existingIds = new Set(existing.map((q) => q.questionId))

  const maxOrder = await prisma.quizQuestion.aggregate({ where: { quizId: id }, _max: { order: true } })
  let nextOrder = (maxOrder._max.order ?? 0) + 1
  let added = 0

  for (const rule of parsed.data.rules) {
    const candidates = await prisma.question.findMany({
      where: {
        archived: false,
        ...(rule.categoryId ? { categoryId: rule.categoryId } : {}),
        ...(rule.difficulty ? { difficulty: rule.difficulty } : {}),
        id: { notIn: [...existingIds] },
      },
    })
    const picked = shuffle(candidates).slice(0, rule.count)

    for (const q of picked) {
      await prisma.quizQuestion.create({
        data: { quizId: id, questionId: q.id, order: nextOrder++ },
      })
      existingIds.add(q.id)
      added++
    }
  }

  return res.status(200).json({ data: { added, message: `${added} soal berhasil ditambahkan secara otomatis` } })
}
