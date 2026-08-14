import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/prisma', () => ({
  default: {
    $transaction: vi.fn((ops: unknown[]) => Promise.all(ops)),
    achievement: { upsert: vi.fn() },
    quizResult: { count: vi.fn() },
    streak: { findUnique: vi.fn() },
    userXp: { findUnique: vi.fn() },
    duel: { count: vi.fn() },
    userAchievement: { findMany: vi.fn(), upsert: vi.fn() },
  },
}))

import prisma from '@/lib/prisma'
import {
  ACHIEVEMENT_CATALOG,
  ensureAchievementCatalog,
  evaluateAchievements,
  getAchievementsForUser,
} from '@/lib/achievements'

const CATALOG_ROWS = (Object.keys(ACHIEVEMENT_CATALOG) as (keyof typeof ACHIEVEMENT_CATALOG)[]).map(
  (key, i) => ({
    id: `ach-${key}`,
    key,
    ...ACHIEVEMENT_CATALOG[key],
    createdAt: new Date(2026, 0, i + 1),
  })
)

describe('ensureAchievementCatalog', () => {
  beforeEach(() => vi.clearAllMocks())

  it('meng-upsert setiap key di ACHIEVEMENT_CATALOG', async () => {
    vi.mocked(prisma.achievement.upsert).mockImplementation(
      (args) => Promise.resolve({ id: `id-${args.create.key}`, ...args.create }) as never
    )

    await ensureAchievementCatalog()

    expect(prisma.achievement.upsert).toHaveBeenCalledTimes(Object.keys(ACHIEVEMENT_CATALOG).length)
    expect(prisma.achievement.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: 'FIRST_QUIZ' },
        create: expect.objectContaining({ key: 'FIRST_QUIZ' }),
      })
    )
  })
})

describe('evaluateAchievements', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(prisma.achievement.upsert).mockImplementation(
      (args) => Promise.resolve(CATALOG_ROWS.find((r) => r.key === args.where.key)) as never
    )
    vi.mocked(prisma.userAchievement.findMany).mockResolvedValue([])
    vi.mocked(prisma.quizResult.count).mockResolvedValue(0)
    vi.mocked(prisma.streak.findUnique).mockResolvedValue(null)
    vi.mocked(prisma.userXp.findUnique).mockResolvedValue(null)
    vi.mocked(prisma.duel.count).mockResolvedValue(0)
  })

  it('tidak unlock apa pun jika belum ada kriteria yang terpenuhi', async () => {
    const result = await evaluateAchievements('u1')
    expect(result).toEqual([])
    expect(prisma.userAchievement.upsert).not.toHaveBeenCalled()
  })

  it('unlock FIRST_QUIZ setelah quizResult pertama', async () => {
    vi.mocked(prisma.quizResult.count).mockResolvedValue(1)

    const result = await evaluateAchievements('u1')

    expect(result).toEqual(['FIRST_QUIZ'])
    expect(prisma.userAchievement.upsert).toHaveBeenCalledWith({
      where: { userId_achievementId: { userId: 'u1', achievementId: 'ach-FIRST_QUIZ' } },
      create: { userId: 'u1', achievementId: 'ach-FIRST_QUIZ' },
      update: {},
    })
  })

  it('unlock STREAK_7 dan STREAK_30 sekaligus jika currentStreak >= 30', async () => {
    vi.mocked(prisma.streak.findUnique).mockResolvedValue({ currentStreak: 30 } as never)

    const result = await evaluateAchievements('u1')

    expect(result).toEqual(expect.arrayContaining(['STREAK_7', 'STREAK_30']))
  })

  it('unlock XP_1000 saat totalXp >= 1000', async () => {
    vi.mocked(prisma.userXp.findUnique).mockResolvedValue({ totalXp: 1000 } as never)
    const result = await evaluateAchievements('u1')
    expect(result).toEqual(['XP_1000'])
  })

  it('unlock DUEL_WINNER saat sudah punya kemenangan duel', async () => {
    vi.mocked(prisma.duel.count).mockResolvedValue(1)
    const result = await evaluateAchievements('u1')
    expect(result).toEqual(['DUEL_WINNER'])
  })

  it('tidak unlock ulang achievement yang sudah dimiliki (idempotent)', async () => {
    vi.mocked(prisma.quizResult.count).mockResolvedValue(1)
    vi.mocked(prisma.userAchievement.findMany).mockResolvedValue([
      { achievement: { key: 'FIRST_QUIZ' } },
    ] as never)

    const result = await evaluateAchievements('u1')

    expect(result).toEqual([])
    expect(prisma.userAchievement.upsert).not.toHaveBeenCalled()
  })
})

describe('getAchievementsForUser', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(prisma.achievement.upsert).mockImplementation(
      (args) => Promise.resolve(CATALOG_ROWS.find((r) => r.key === args.where.key)) as never
    )
  })

  it('menandai unlockedAt null untuk achievement yang belum didapat', async () => {
    vi.mocked(prisma.userAchievement.findMany).mockResolvedValue([])

    const result = await getAchievementsForUser('u1')

    expect(result).toHaveLength(Object.keys(ACHIEVEMENT_CATALOG).length)
    expect(result.every((a) => a.unlockedAt === null)).toBe(true)
  })

  it('mengisi unlockedAt untuk achievement yang sudah didapat', async () => {
    const unlockedAt = new Date('2026-08-01T00:00:00Z')
    vi.mocked(prisma.userAchievement.findMany).mockResolvedValue([
      { achievementId: 'ach-FIRST_QUIZ', unlockedAt },
    ] as never)

    const result = await getAchievementsForUser('u1')

    const firstQuiz = result.find((a) => a.key === 'FIRST_QUIZ')
    expect(firstQuiz?.unlockedAt).toBe(unlockedAt.toISOString())
  })
})
