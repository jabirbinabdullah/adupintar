import type { NextApiRequest } from 'next'
import { finalizePreviousWeekRankings, TIER_LABEL } from '@/lib/league'
import { createNotifications } from '@/lib/notifications'
import type { NextApiResponseServerIO } from '../socket'

// Dipicu Vercel Cron tiap Senin dini hari WIB (lihat vercel.json). Vercel
// otomatis mengirim header `Authorization: Bearer $CRON_SECRET` saat
// CRON_SECRET di-set di environment — sama seperti cron/streak-reminder.ts.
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
    const finalized = await finalizePreviousWeekRankings()

    const io = res.socket?.server?.io
    for (const entry of finalized) {
      await createNotifications(
        [entry.userId],
        'LEAGUE_RESULT',
        `Liga ${TIER_LABEL[entry.tier]} minggu lalu berakhir — kamu peringkat #${entry.rank} dengan ${entry.xpGained} XP`,
        io,
        '/leaderboard'
      )
    }

    res.status(200).json({
      data: {
        entriesFinalized: finalized.length,
        leaguesFinalized: finalized.filter((e) => e.rank === 1).length,
      },
    })
  } catch (error) {
    console.error('League finalize cron error:', error)
    res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
