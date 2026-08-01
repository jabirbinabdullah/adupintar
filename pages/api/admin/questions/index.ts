import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { z } from 'zod'
import { Prisma } from '@prisma/client'

const createSchema = z.object({
  content: z.string().min(5, 'Soal minimal 5 karakter').max(1000),
  type: z.enum(['MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER']),
  options: z.array(z.string().min(1)).min(2).max(4).optional(),
  correctAnswer: z.string(),
  explanation: z.string().max(500).optional(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']),
  points: z.number().int().min(1).max(10),
  categoryId: z.string(),
  tags: z.array(z.string()).optional(),
})

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  if (req.method === 'GET') {
    const { categoryId, difficulty, type, q, archived, page } = req.query
    const pageNum = Math.max(1, Number(page ?? 1))
    const take = 20

    const where = {
      ...(categoryId && typeof categoryId === 'string' ? { categoryId } : {}),
      ...(difficulty && typeof difficulty === 'string'
        ? { difficulty: difficulty as 'EASY' | 'MEDIUM' | 'HARD' }
        : {}),
      ...(type && typeof type === 'string'
        ? { type: type as 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER' }
        : {}),
      ...(q && typeof q === 'string'
        ? { content: { contains: q, mode: 'insensitive' as const } }
        : {}),
      archived: archived === 'true' ? true : false,
    }

    const [questions, total] = await Promise.all([
      prisma.question.findMany({
        where,
        include: { category: true },
        orderBy: { createdAt: 'desc' },
        skip: (pageNum - 1) * take,
        take,
      }),
      prisma.question.count({ where }),
    ])

    return res
      .status(200)
      .json({ data: { questions, total, page: pageNum, pages: Math.ceil(total / take) } })
  }

  if (req.method === 'POST') {
    const parsed = createSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })
    const {
      content,
      type,
      options,
      correctAnswer,
      explanation,
      difficulty,
      points,
      categoryId,
      tags,
    } = parsed.data

    // Validasi options untuk MC
    if (type === 'MULTIPLE_CHOICE') {
      if (!options || options.length < 2)
        return res.status(400).json({ error: 'Pilihan ganda membutuhkan minimal 2 pilihan' })
      const answerIdx = Number(correctAnswer)
      if (isNaN(answerIdx) || answerIdx < 0 || answerIdx >= options.length) {
        return res.status(400).json({ error: 'Jawaban benar tidak valid' })
      }
    }
    if (type === 'TRUE_FALSE' && !['0', '1'].includes(correctAnswer)) {
      return res.status(400).json({ error: 'Jawaban benar/salah harus 0 atau 1' })
    }
    if (type === 'SHORT_ANSWER' && !correctAnswer.trim()) {
      return res.status(400).json({ error: 'Jawaban isian tidak boleh kosong' })
    }

    const cat = await prisma.category.findUnique({ where: { id: categoryId } })
    if (!cat) return res.status(400).json({ error: 'Kategori tidak ditemukan' })

    const question = await prisma.question.create({
      data: {
        content,
        type,
        options:
          type === 'MULTIPLE_CHOICE'
            ? options
            : type === 'TRUE_FALSE'
              ? ['Benar', 'Salah']
              : Prisma.JsonNull,
        correctAnswer,
        explanation,
        difficulty,
        points,
        categoryId,
        tags: tags ?? [],
        createdById: session.user.id,
      },
      include: { category: true },
    })
    return res.status(201).json({ data: question })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
