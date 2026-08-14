import prisma from '@/lib/prisma'
import { awardXp } from '@/lib/xp'
import { jakartaDateString, yesterdayJakartaDateString } from '@/lib/dateJakarta'

export { jakartaDateString, yesterdayJakartaDateString }

// Bonus refund saat wager streak menang — dobel dari yang dipertaruhkan
// (contoh: pasang 20 XP, menang dapat 40 XP kembali, untung bersih 20 XP).
const WAGER_WIN_MULTIPLIER = 2

// Catat aktivitas hari ini untuk streak user. Dipanggil sekali per pemain saat
// kuis selesai — satu sesi kuis dianggap satu "aktivitas hari ini".
export async function recordDailyActivity(
  userId: string
): Promise<{ currentStreak: number; isNewDay: boolean; wagerResult?: 'WON' | 'LOST' }> {
  const today = jakartaDateString()
  const existing = await prisma.streak.findUnique({ where: { userId } })

  if (!existing) {
    const created = await prisma.streak.create({
      data: { userId, currentStreak: 1, longestStreak: 1, lastActiveDate: today },
    })
    return { currentStreak: created.currentStreak, isNewDay: true }
  }

  if (existing.lastActiveDate === today) {
    return { currentStreak: existing.currentStreak, isNewDay: false }
  }

  const isConsecutive = existing.lastActiveDate === yesterdayJakartaDateString()
  const nextStreak = isConsecutive ? existing.currentStreak + 1 : 1

  // Resolusi "streak wager" (8.1 slice 2) — menang: refund + bonus lewat
  // awardXp (masuk XpLog & ikut kehitung di liga mingguan berjalan). Kalah:
  // XP yang dipertaruhkan sudah didebit saat wager dipasang, jadi cukup hilang.
  let wagerResult: 'WON' | 'LOST' | undefined
  const wagerReset = existing.wagerXp ? { wagerXp: null, wagerDate: null } : {}
  if (existing.wagerXp) {
    wagerResult = isConsecutive ? 'WON' : 'LOST'
    if (isConsecutive) {
      await awardXp(userId, 'STREAK_WAGER_WON', existing.wagerXp * WAGER_WIN_MULTIPLIER)
    }
  }

  const updated = await prisma.streak.update({
    where: { userId },
    data: {
      currentStreak: nextStreak,
      longestStreak: Math.max(existing.longestStreak, nextStreak),
      lastActiveDate: today,
      ...wagerReset,
    },
  })
  return { currentStreak: updated.currentStreak, isNewDay: true, wagerResult }
}
