import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { saveAssessmentAnswerSchema } from '@/lib/schemas'
import { loadAttemptEnforceExpiry } from '@/lib/assessment'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { attemptId, questionId } = req.query
  if (typeof attemptId !== 'string' || typeof questionId !== 'string') {
    return res.status(400).json({ error: 'ID tidak valid' })
  }

  if (req.method !== 'PATCH') return res.status(405).json({ error: 'Method not allowed' })

  const parsed = saveAssessmentAnswerSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

  const attempt = await loadAttemptEnforceExpiry(attemptId)
  if (!attempt) return res.status(404).json({ error: 'Attempt tidak ditemukan' })
  if (attempt.userId !== session.user.id) return res.status(403).json({ error: 'Akses ditolak' })
  if (attempt.status !== 'IN_PROGRESS') {
    return res.status(410).json({ error: 'Waktu ujian telah habis atau sudah disubmit' })
  }

  try {
    const answer = await prisma.assessmentAnswer.update({
      where: { attemptId_questionId: { attemptId, questionId } },
      // Jawaban kosong/spasi saja = siswa menghapus jawabannya → null (belum dijawab).
      // Jawaban berisi tidak diubah (opsi pilihan ganda dicocokkan persis sebagai teks).
      data: {
        answer: parsed.data.answer.trim() === '' ? null : parsed.data.answer,
        answeredAt: new Date(),
      },
    })
    return res.status(200).json({ data: answer })
  } catch {
    return res.status(404).json({ error: 'Soal tidak ditemukan dalam attempt ini' })
  }
}
