import prisma from '@/lib/prisma'
import type { Achievement } from '@prisma/client'

// Katalog rule-based — dievaluasi dari data yang sudah dikumpulkan (QuizResult,
// Streak, UserXp, Duel), bukan ditentukan admin lewat CRUD. Baris Achievement
// di DB di-upsert lazily dari katalog ini (lihat ensureAchievementCatalog),
// jadi menambah achievement baru cukup menambah entri di sini.
export const ACHIEVEMENT_CATALOG = {
  FIRST_QUIZ: {
    name: 'Langkah Pertama',
    description: 'Selesaikan kuis pertamamu',
    icon: '🎯',
  },
  QUIZ_MARATHON_50: {
    name: 'Maraton Kuis',
    description: 'Selesaikan 50 kuis',
    icon: '🏃',
  },
  STREAK_7: {
    name: 'Seminggu Beruntun',
    description: 'Capai streak 7 hari berturut-turut',
    icon: '🔥',
  },
  STREAK_30: {
    name: 'Sebulan Beruntun',
    description: 'Capai streak 30 hari berturut-turut',
    icon: '🏆',
  },
  XP_1000: {
    name: 'Kolektor XP',
    description: 'Kumpulkan 1000 total XP',
    icon: '⭐',
  },
  DUEL_WINNER: {
    name: 'Juara Duel',
    description: 'Menangkan duel pertamamu',
    icon: '⚔️',
  },
} as const satisfies Record<string, { name: string; description: string; icon: string }>

export type AchievementKey = keyof typeof ACHIEVEMENT_CATALOG

// Pastikan semua baris katalog ada di DB — dipanggil sebelum query supaya
// achievement yang belum pernah di-unlock siapa pun tetap tampil (terkunci)
// di AchievementGrid, bukan cuma yang sudah pernah didapat seseorang.
export async function ensureAchievementCatalog(): Promise<Achievement[]> {
  const keys = Object.keys(ACHIEVEMENT_CATALOG) as AchievementKey[]
  return prisma.$transaction(
    keys.map((key) =>
      prisma.achievement.upsert({
        where: { key },
        create: { key, ...ACHIEVEMENT_CATALOG[key] },
        update: {},
      })
    )
  )
}

// Cek statistik user terhadap semua kriteria, unlock yang baru memenuhi syarat.
// Idempotent & aman dipanggil berulang — achievement yang sudah unlocked dilewati.
export async function evaluateAchievements(userId: string): Promise<AchievementKey[]> {
  const [catalogRows, quizCount, streak, xp, duelWins, unlocked] = await Promise.all([
    ensureAchievementCatalog(),
    prisma.quizResult.count({ where: { userId } }),
    prisma.streak.findUnique({ where: { userId } }),
    prisma.userXp.findUnique({ where: { userId } }),
    prisma.duel.count({ where: { winnerId: userId } }),
    prisma.userAchievement.findMany({
      where: { userId },
      select: { achievement: { select: { key: true } } },
    }),
  ])

  const unlockedKeys = new Set(unlocked.map((u) => u.achievement.key))
  const eligible: AchievementKey[] = []
  if (quizCount >= 1) eligible.push('FIRST_QUIZ')
  if (quizCount >= 50) eligible.push('QUIZ_MARATHON_50')
  if ((streak?.currentStreak ?? 0) >= 7) eligible.push('STREAK_7')
  if ((streak?.currentStreak ?? 0) >= 30) eligible.push('STREAK_30')
  if ((xp?.totalXp ?? 0) >= 1000) eligible.push('XP_1000')
  if (duelWins >= 1) eligible.push('DUEL_WINNER')

  const newlyUnlocked = eligible.filter((key) => !unlockedKeys.has(key))
  if (newlyUnlocked.length === 0) return []

  const byKey = new Map(catalogRows.map((a) => [a.key as AchievementKey, a]))
  for (const key of newlyUnlocked) {
    const achievement = byKey.get(key)
    if (!achievement) continue
    await prisma.userAchievement.upsert({
      where: { userId_achievementId: { userId, achievementId: achievement.id } },
      create: { userId, achievementId: achievement.id },
      update: {},
    })
  }

  return newlyUnlocked
}

export type AchievementView = {
  key: string
  name: string
  description: string
  icon: string
  unlockedAt: string | null
}

// Dipakai bersama oleh Server Component (app/profile) dan route API
// pages/api/gamification/achievements.ts.
export async function getAchievementsForUser(userId: string): Promise<AchievementView[]> {
  const [catalogRows, mine] = await Promise.all([
    ensureAchievementCatalog(),
    prisma.userAchievement.findMany({
      where: { userId },
      select: { achievementId: true, unlockedAt: true },
    }),
  ])

  const unlockedMap = new Map(mine.map((m) => [m.achievementId, m.unlockedAt]))

  return catalogRows
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((a) => ({
      key: a.key,
      name: a.name,
      description: a.description,
      icon: a.icon,
      unlockedAt: unlockedMap.get(a.id)?.toISOString() ?? null,
    }))
}
