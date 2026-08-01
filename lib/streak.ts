import prisma from '@/lib/prisma'

const ONE_DAY_MS = 24 * 60 * 60 * 1000

// Tanggal "YYYY-MM-DD" di zona Asia/Jakarta (WIB, UTC+7, tanpa DST).
// Dipakai sebagai batas hari untuk streak supaya konsisten dengan target pasar,
// bukan batas hari UTC server yang bisa salah geser untuk user yang main larut malam.
export function jakartaDateString(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(d)
}

export function yesterdayJakartaDateString(d: Date = new Date()): string {
  return jakartaDateString(new Date(d.getTime() - ONE_DAY_MS))
}

// Catat aktivitas hari ini untuk streak user. Dipanggil sekali per pemain saat
// kuis selesai — satu sesi kuis dianggap satu "aktivitas hari ini".
export async function recordDailyActivity(
  userId: string
): Promise<{ currentStreak: number; isNewDay: boolean }> {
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
  const updated = await prisma.streak.update({
    where: { userId },
    data: {
      currentStreak: nextStreak,
      longestStreak: Math.max(existing.longestStreak, nextStreak),
      lastActiveDate: today,
    },
  })
  return { currentStreak: updated.currentStreak, isNewDay: true }
}
