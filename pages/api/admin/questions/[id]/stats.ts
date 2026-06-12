import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'

export type QuestionStatsData = {
  timesAnswered: number
  timesCorrect: number
  accuracyRate: number // 0-100, -1 jika belum ada data
  avgTimeSpent: number | null // detik, null jika tidak ada data timeSpent
  distinctCompetitions: number
  monthlyTrend: { month: string; answered: number; correct: number }[]
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session || session.user.role !== 'ADMIN')
    return res.status(403).json({ error: 'Akses ditolak' })

  const { id } = req.query as { id: string }

  const question = await prisma.question.findUnique({
    where: { id },
    select: { timesAnswered: true, timesCorrect: true },
  })
  if (!question) return res.status(404).json({ error: 'Soal tidak ditemukan' })

  // setDate(1) lebih dulu agar setMonth tidak overflow di bulan ≤ 28 hari
  const sixMonthsAgo = new Date()
  sixMonthsAgo.setDate(1)
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5)
  sixMonthsAgo.setHours(0, 0, 0, 0)

  // Tiga query independen — jalankan paralel
  const [timeAgg, distinctResult, recentAnswers] = await Promise.all([
    // Rata-rata waktu jawab
    prisma.questionAnswer.aggregate({
      where: { questionId: id, timeSpent: { not: null } },
      _avg: { timeSpent: true },
    }),
    // Jumlah kompetisi unik tempat soal ini dijawab
    prisma.questionAnswer.findMany({
      where: { questionId: id, competitionId: { not: null } },
      select: { competitionId: true },
      distinct: ['competitionId'],
    }),
    // Tren 6 bulan terakhir
    prisma.questionAnswer.findMany({
      where: { questionId: id, answeredAt: { gte: sixMonthsAgo } },
      select: { isCorrect: true, answeredAt: true },
    }),
  ])

  // Kelompokkan per bulan (YYYY-MM)
  const byMonth: Record<string, { answered: number; correct: number }> = {}
  for (const a of recentAnswers) {
    const month = a.answeredAt.toISOString().slice(0, 7)
    if (!byMonth[month]) byMonth[month] = { answered: 0, correct: 0 }
    byMonth[month].answered++
    if (a.isCorrect) byMonth[month].correct++
  }

  // Pastikan semua 6 bulan terakhir ada di output (meski 0)
  // setDate(1) dulu agar setMonth tidak overflow ke bulan berikutnya
  const monthlyTrend: QuestionStatsData['monthlyTrend'] = []
  for (let i = 5; i >= 0; i--) {
    const d = new Date()
    d.setDate(1)
    d.setMonth(d.getMonth() - i)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    monthlyTrend.push({ month: key, ...(byMonth[key] ?? { answered: 0, correct: 0 }) })
  }

  const { timesAnswered, timesCorrect } = question
  const data: QuestionStatsData = {
    timesAnswered,
    timesCorrect,
    accuracyRate: timesAnswered > 0 ? Math.round((timesCorrect / timesAnswered) * 100) : -1,
    avgTimeSpent: timeAgg._avg.timeSpent ? Math.round(timeAgg._avg.timeSpent * 10) / 10 : null,
    distinctCompetitions: distinctResult.length,
    monthlyTrend,
  }

  return res.status(200).json({ data })
}
