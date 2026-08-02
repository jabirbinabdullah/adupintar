import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { assignAssessmentQuestionsSchema } from '@/lib/schemas'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method !== 'PUT') return res.status(405).json({ error: 'Method not allowed' })

  const parsed = assignAssessmentQuestionsSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

  const assessment = await prisma.assessment.findUnique({
    where: { id },
    include: { _count: { select: { attempts: true } } },
  })
  if (!assessment) return res.status(404).json({ error: 'Ujian tidak ditemukan' })
  if (assessment._count.attempts > 0) {
    return res.status(400).json({
      error: 'Daftar soal tidak bisa diubah karena sudah ada siswa yang mengerjakan ujian ini',
    })
  }

  const { questions } = parsed.data
  const questionIds = questions.map((q) => q.questionId)

  const found = await prisma.question.findMany({
    where: { id: { in: questionIds }, archived: false },
    select: { id: true, type: true },
  })
  const foundIds = new Set(found.map((q) => q.id))
  const missing = questionIds.filter((qid) => !foundIds.has(qid))
  if (missing.length > 0) {
    return res.status(400).json({ error: 'Ada soal yang tidak ditemukan atau sudah diarsipkan' })
  }
  const shortAnswer = found.filter((q) => q.type === 'SHORT_ANSWER')
  if (shortAnswer.length > 0) {
    return res.status(400).json({
      error: 'Soal tipe isian singkat belum didukung untuk ujian (butuh penilaian manual)',
    })
  }

  const assessmentQuestions = await prisma.$transaction(async (tx) => {
    await tx.assessmentQuestion.deleteMany({ where: { assessmentId: id } })
    await tx.assessmentQuestion.createMany({
      data: questions.map((q, index) => ({
        assessmentId: id,
        questionId: q.questionId,
        points: q.points ?? null,
        order: index + 1,
      })),
    })
    return tx.assessmentQuestion.findMany({
      where: { assessmentId: id },
      orderBy: { order: 'asc' },
      include: { question: { include: { category: true } } },
    })
  })

  return res.status(200).json({ data: assessmentQuestions })
}
