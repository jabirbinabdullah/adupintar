import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { rateLimit } from '@/lib/rateLimit'

const ratingSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(300).optional(),
})

// Recompute rata-rata & jumlah rating dalam transaksi yang sama dengan
// write-nya, supaya Quiz.ratingAvg/ratingCount (field denormalized untuk sort
// "Rating Tertinggi" di discovery) tidak pernah kelihatan stale di antara dua
// request.
async function recomputeRatingAggregate(quizId: string) {
  return prisma.$transaction(async (tx) => {
    const agg = await tx.quizRating.aggregate({
      where: { quizId },
      _avg: { rating: true },
      _count: { rating: true },
    })
    return tx.quiz.update({
      where: { id: quizId },
      data: {
        ratingAvg: agg._avg.rating ?? 0,
        ratingCount: agg._count.rating,
      },
      select: { ratingAvg: true, ratingCount: true },
    })
  })
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const quizId = String(req.query.quizId)

  const quiz = await prisma.quiz.findUnique({
    where: { id: quizId },
    select: { isPublic: true, isFlagged: true },
  })
  if (!quiz || !quiz.isPublic || quiz.isFlagged) {
    return res.status(404).json({ error: 'Kuis tidak ditemukan' })
  }

  if (req.method === 'PUT') {
    const limited = await rateLimit(`quiz-rating:${session.user.id}`, 10, 60)
    if (!limited.success) {
      return res.status(429).json({ error: 'Terlalu banyak percobaan, coba lagi sebentar' })
    }

    const parsed = ratingSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

    await prisma.quizRating.upsert({
      where: { quizId_userId: { quizId, userId: session.user.id } },
      create: { quizId, userId: session.user.id, ...parsed.data },
      update: { ...parsed.data },
    })
    const result = await recomputeRatingAggregate(quizId)

    return res.status(200).json({ data: result })
  }

  if (req.method === 'DELETE') {
    await prisma.quizRating.deleteMany({ where: { quizId, userId: session.user.id } })
    const result = await recomputeRatingAggregate(quizId)

    return res.status(200).json({ data: result })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
