import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { loadAttemptEnforceExpiry } from '@/lib/assessment'
import { buildAssessmentRekapPdf } from '@/lib/assessmentPdf'

const querySchema = z.object({
  id: z.string().min(1),
  kelasId: z.string().min(1).optional(),
})

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const query = querySchema.safeParse(req.query)
  if (!query.success) return res.status(400).json({ error: 'ID tidak valid' })
  const { id, kelasId } = query.data

  try {
    // Lazy sweep yang sama dengan halaman rekap: dokumen cetak tidak boleh
    // menulis "Sedang Mengerjakan" untuk attempt yang waktunya sudah habis.
    const stale = await prisma.assessmentAttempt.findMany({
      where: { assessmentId: id, status: 'IN_PROGRESS', expiresAt: { lt: new Date() } },
      select: { id: true },
    })
    await Promise.all(stale.map((a) => loadAttemptEnforceExpiry(a.id)))

    const assessment = await prisma.assessment.findUnique({
      where: { id },
      include: {
        questions: { select: { points: true, question: { select: { points: true } } } },
        attempts: {
          where: { user: kelasId ? { kelasId } : undefined },
          include: {
            user: { select: { name: true, kelas: { select: { name: true } } } },
            _count: {
              select: {
                answers: {
                  where: {
                    answer: { not: null },
                    isCorrect: null,
                    question: { type: 'SHORT_ANSWER' },
                  },
                },
              },
            },
          },
        },
      },
    })

    if (!assessment) return res.status(404).json({ error: 'Ujian tidak ditemukan' })

    const pdf = await buildAssessmentRekapPdf({
      title: assessment.title,
      type: assessment.type,
      windowStart: assessment.windowStart,
      windowEnd: assessment.windowEnd,
      durationMinutes: assessment.durationMinutes,
      questionCount: assessment.questions.length,
      maxScore: assessment.questions.reduce((sum, q) => sum + (q.points ?? q.question.points), 0),
      rows: assessment.attempts.map((a) => ({
        name: a.user.name,
        kelas: a.user.kelas?.name ?? null, // nama resmi, bukan julukan
        status: a.status,
        score: a.score,
        pendingGrading: a._count.answers,
      })),
    })

    const safeName = assessment.title.replace(/[^a-z0-9]/gi, '_').slice(0, 40)
    const filename = `ujian_${safeName}_${Date.now()}.pdf`

    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.setHeader('Content-Length', pdf.length)
    return res.status(200).send(pdf)
  } catch (error) {
    console.error('Export PDF error:', error)
    return res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
