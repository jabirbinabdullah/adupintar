import type { NextApiRequest } from 'next'
import prisma from '@/lib/prisma'
import { createNotifications } from '@/lib/notifications'
import { yesterdayJakartaDateString } from '@/lib/streak'
import type { NextApiResponseServerIO } from '../socket'

// Dipicu Vercel Cron (lihat vercel.json). Vercel otomatis mengirim header
// `Authorization: Bearer $CRON_SECRET` saat CRON_SECRET di-set di environment.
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
    const atRisk = await prisma.streak.findMany({
      where: {
        lastActiveDate: yesterdayJakartaDateString(),
        currentStreak: { gt: 0 },
      },
      select: { userId: true },
    })
    const userIds = atRisk.map((s) => s.userId)

    const io = res.socket?.server?.io
    await createNotifications(
      userIds,
      'STREAK_REMINDER',
      'Streak kamu bakal hilang! Main kuis hari ini biar tetap lanjut 🔥',
      io
    )

    res.status(200).json({ data: { remindedCount: userIds.length } })
  } catch (error) {
    console.error('Streak reminder cron error:', error)
    res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
