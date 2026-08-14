import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { rateLimit } from '@/lib/rateLimit'
import { streakWagerSchema } from '@/lib/schemas'
import { awardXp } from '@/lib/xp'
import { jakartaDateString, yesterdayJakartaDateString } from '@/lib/streak'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const rl = await rateLimit(`streak-wager:${session.user.id}`, 5, 3600)
  if (!rl.success) {
    return res.status(429).json({ error: 'Terlalu banyak percobaan, coba lagi nanti' })
  }

  const parsed = streakWagerSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })
  const { amount } = parsed.data

  const userId = session.user.id
  const [streak, xp] = await Promise.all([
    prisma.streak.findUnique({ where: { userId } }),
    prisma.userXp.findUnique({ where: { userId } }),
  ])

  if (!streak || streak.currentStreak <= 0) {
    return res.status(400).json({ error: 'Belum ada streak aktif untuk dipertaruhkan' })
  }
  if (streak.lastActiveDate !== yesterdayJakartaDateString()) {
    return res.status(400).json({ error: 'Streak kamu tidak sedang berisiko hari ini' })
  }
  if (streak.wagerXp) {
    return res.status(409).json({ error: 'Sudah ada wager aktif untuk hari ini' })
  }
  if ((xp?.totalXp ?? 0) < amount) {
    return res.status(400).json({ error: 'XP tidak cukup untuk wager ini' })
  }

  await awardXp(userId, 'STREAK_WAGER_PLACED', -amount)
  await prisma.streak.update({
    where: { userId },
    data: { wagerXp: amount, wagerDate: jakartaDateString() },
  })

  return res.status(200).json({ data: { wagerXp: amount } })
}
