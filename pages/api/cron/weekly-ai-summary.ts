import type { NextApiRequest } from 'next'
import prisma from '@/lib/prisma'
import { generateWeeklySummary } from '@/lib/ai'
import { getPracticeRecommendations } from '@/lib/recommendations'
import { createNotifications } from '@/lib/notifications'
import type { NextApiResponseServerIO } from '../socket'

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000

// Dipicu Vercel Cron tiap Senin dini hari WIB (lihat vercel.json), digeser
// setelah cron/league-finalize supaya tidak berebut load. Vercel otomatis
// mengirim header `Authorization: Bearer $CRON_SECRET` — sama seperti
// cron/streak-reminder.ts & cron/league-finalize.ts.
export default async function handler(req: NextApiRequest, res: NextApiResponseServerIO) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  if (
    !process.env.CRON_SECRET ||
    req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return res.status(401).json({ error: 'Tidak terautentikasi' })
  }

  try {
    const since = new Date(Date.now() - SEVEN_DAYS_MS)
    const users = await prisma.user.findMany({
      where: { aiInsightsEnabled: true },
      select: { id: true, name: true },
    })

    const io = res.socket?.server?.io
    let sentCount = 0

    for (const user of users) {
      const [quizResults, xpLogs, streak, recommendations] = await Promise.all([
        prisma.quizResult.findMany({
          where: { userId: user.id, playedAt: { gte: since } },
          select: { score: true },
        }),
        prisma.xpLog.findMany({
          where: { userId: user.id, createdAt: { gte: since } },
          select: { amount: true },
        }),
        prisma.streak.findUnique({ where: { userId: user.id }, select: { currentStreak: true } }),
        getPracticeRecommendations(user.id),
      ])

      // Tidak ada aktivitas minggu ini — tidak ada yang perlu diringkas.
      if (quizResults.length === 0) continue

      try {
        const summary = await generateWeeklySummary({
          displayName: user.name,
          quizzesPlayed: quizResults.length,
          totalScore: quizResults.reduce((sum, r) => sum + r.score, 0),
          xpGained: xpLogs.reduce((sum, l) => sum + l.amount, 0),
          currentStreak: streak?.currentStreak ?? 0,
          weakestCategory: recommendations[0]?.categoryName ?? null,
        })
        if (!summary) continue

        await createNotifications([user.id], 'WEEKLY_AI_SUMMARY', summary, io, '/profile')
        sentCount += 1
      } catch (err) {
        console.error('[weekly-ai-summary] gagal generate untuk', user.id, err)
      }
    }

    res.status(200).json({ data: { sentCount, eligibleUsers: users.length } })
  } catch (error) {
    console.error('Weekly AI summary cron error:', error)
    res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
