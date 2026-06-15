import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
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

  const userPrompt = `Buat ${count} soal kuis bertipe ${typeLabel} tentang topik: "${topic}".
Kategori: ${category.name}. Tingkat kesulitan: ${diffLabel}.

${typeInstructions}

Kembalikan JSON dengan format berikut:
{
  "soal": [
    {
      "content": "teks soal di sini",
      ${type === 'MULTIPLE_CHOICE' ? '"options": ["Opsi A", "Opsi B", "Opsi C", "Opsi D"],' : ''}
      "correctAnswer": "${type === 'MULTIPLE_CHOICE' ? 'A/B/C/D' : type === 'TRUE_FALSE' ? 'Benar/Salah' : 'jawaban'}",
      "explanation": "penjelasan singkat mengapa jawaban ini benar",
      "points": ${difficulty === 'EASY' ? 1 : difficulty === 'MEDIUM' ? 2 : 3}
    }
  ]
}

Pastikan soal relevan, akurat secara faktual, menggunakan bahasa Indonesia yang baik, dan tidak ambigu.`

  try {
    const response = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages: [
          {
            role: 'system',
            content:
              'Kamu adalah pembuat soal kuis profesional berbahasa Indonesia. Kembalikan HANYA JSON sesuai format yang diminta, tanpa teks lain.',
          },
          { role: 'user', content: userPrompt },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.7,
      }),
    })

    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      console.error('[deepseek generate]', err)
      return res.status(502).json({ error: 'DeepSeek API error. Coba lagi.' })
    }

    const data = (await response.json()) as {
      choices: Array<{ message: { content: string } }>
    }
    const content = data.choices[0]?.message?.content ?? ''
    const parsed2 = JSON.parse(content) as { soal: Array<Record<string, unknown>> }
    const rawQuestions = parsed2.soal

    if (!Array.isArray(rawQuestions)) {
      return res.status(500).json({ error: 'Format respons AI tidak valid' })
    }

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
