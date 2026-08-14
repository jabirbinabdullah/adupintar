import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { z } from 'zod'
import { generateQuestions, DeepSeekApiError, AiFormatError } from '@/lib/ai'

const requestSchema = z.object({
  topic: z.string().min(3).max(200),
  categoryId: z.string(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']),
  type: z.enum(['MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER']),
  count: z.number().int().min(1).max(10),
})

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const parsed = requestSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

  const { topic, categoryId, difficulty, type, count } = parsed.data

  const category = await prisma.category.findUnique({ where: { id: categoryId } })
  if (!category) return res.status(400).json({ error: 'Kategori tidak ditemukan' })

  try {
    const questions = await generateQuestions({
      topic,
      categoryName: category.name,
      difficulty,
      type,
      count,
    })
    return res.status(200).json({ data: { questions, categoryId, category: category.name } })
  } catch (err) {
    if (err instanceof DeepSeekApiError) {
      return res.status(502).json({ error: 'DeepSeek API error. Coba lagi.' })
    }
    if (err instanceof AiFormatError) {
      return res.status(500).json({ error: err.message })
    }
    console.error('[generate questions]', err)
    return res.status(500).json({ error: 'Gagal generate soal. Coba lagi.' })
  }
}
