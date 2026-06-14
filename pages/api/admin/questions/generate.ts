import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'

const requestSchema = z.object({
  topic: z.string().min(3).max(200),
  categoryId: z.string(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']),
  type: z.enum(['MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER']),
  count: z.number().int().min(1).max(10),
})

type GeneratedQuestion = {
  content: string
  type: 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER'
  options?: string[]
  correctAnswer: string
  explanation: string
  difficulty: 'EASY' | 'MEDIUM' | 'HARD'
  points: number
}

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

  const typeLabel =
    type === 'MULTIPLE_CHOICE'
      ? 'pilihan ganda (4 opsi A-D)'
      : type === 'TRUE_FALSE'
        ? 'benar/salah'
        : 'isian singkat'
  const diffLabel = difficulty === 'EASY' ? 'mudah' : difficulty === 'MEDIUM' ? 'sedang' : 'sulit'

  const typeInstructions =
    type === 'MULTIPLE_CHOICE'
      ? `- Setiap soal harus memiliki tepat 4 pilihan jawaban (A, B, C, D)
- "correctAnswer" berisi huruf pilihan yang benar: "A", "B", "C", atau "D"`
      : type === 'TRUE_FALSE'
        ? `- Setiap soal adalah pernyataan yang bisa dinilai benar atau salah
- "correctAnswer" berisi "Benar" atau "Salah"`
        : `- Setiap soal dijawab dengan teks singkat (1-5 kata)
- "correctAnswer" berisi jawaban yang diterima`

  const prompt = `Kamu adalah pembuat soal kuis profesional berbahasa Indonesia.
Buat ${count} soal kuis bertipe ${typeLabel} tentang topik: "${topic}".
Kategori: ${category.name}. Tingkat kesulitan: ${diffLabel}.

${typeInstructions}

Kembalikan HANYA JSON array berikut (tanpa teks lain):
[
  {
    "content": "teks soal di sini",
    ${type === 'MULTIPLE_CHOICE' ? '"options": ["Opsi A", "Opsi B", "Opsi C", "Opsi D"],' : ''}
    "correctAnswer": "${type === 'MULTIPLE_CHOICE' ? 'A/B/C/D' : type === 'TRUE_FALSE' ? 'Benar/Salah' : 'jawaban'}",
    "explanation": "penjelasan singkat mengapa jawaban ini benar",
    "points": ${difficulty === 'EASY' ? 1 : difficulty === 'MEDIUM' ? 2 : 3}
  }
]

Pastikan soal:
- Relevan dengan topik dan kategori
- Akurat secara faktual
- Menggunakan bahasa Indonesia yang baik dan benar
- Tidak ambigu`

  try {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

    const message = await client.messages.create({
      model: 'claude-opus-4-8',
      max_tokens: 4096,
      messages: [{ role: 'user', content: prompt }],
    })

    const rawText = message.content[0]?.type === 'text' ? message.content[0].text : ''

    // Ekstrak JSON dari respons
    const jsonMatch = rawText.match(/\[[\s\S]*\]/)
    if (!jsonMatch) return res.status(500).json({ error: 'Format respons AI tidak valid' })

    const rawQuestions = JSON.parse(jsonMatch[0]) as Array<Record<string, unknown>>

    // Normalisasi ke format internal
    const questions: GeneratedQuestion[] = rawQuestions.map((q) => {
      if (type === 'MULTIPLE_CHOICE') {
        const opts = q.options as string[]
        const answerLetter = String(q.correctAnswer).toUpperCase().trim()
        const idx = ['A', 'B', 'C', 'D'].indexOf(answerLetter)
        return {
          content: String(q.content),
          type,
          options: opts,
          correctAnswer: idx >= 0 ? String(idx) : '0',
          explanation: String(q.explanation ?? ''),
          difficulty,
          points: Number(q.points ?? 1),
        }
      }
      if (type === 'TRUE_FALSE') {
        const ans = String(q.correctAnswer).toLowerCase()
        return {
          content: String(q.content),
          type,
          options: ['Benar', 'Salah'],
          correctAnswer: ans === 'benar' || ans === 'true' ? '0' : '1',
          explanation: String(q.explanation ?? ''),
          difficulty,
          points: Number(q.points ?? 1),
        }
      }
      return {
        content: String(q.content),
        type,
        correctAnswer: String(q.correctAnswer ?? ''),
        explanation: String(q.explanation ?? ''),
        difficulty,
        points: Number(q.points ?? 1),
      }
    })

    return res.status(200).json({ data: { questions, categoryId, category: category.name } })
  } catch (err) {
    console.error('[generate questions]', err)
    return res.status(500).json({ error: 'Gagal generate soal. Coba lagi.' })
  }
}
