import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/prisma', () => ({
  default: {
    weeklyLeagueEntry: {
      findFirst: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    weeklyLeague: {
      upsert: vi.fn(),
      findMany: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    $transaction: vi.fn((ops: unknown[]) => Promise.all(ops)),
  },
}))

import prisma from '@/lib/prisma'
import {
  tierForTotalXp,
  currentWeekStartJakarta,
  previousWeekStartJakarta,
  addWeeklyLeagueXp,
  getWeeklyLeagueForUser,
  finalizePreviousWeekRankings,
} from '@/lib/league'

describe('tierForTotalXp', () => {
  it('memetakan totalXp ke band tier yang benar', () => {
    expect(tierForTotalXp(0)).toBe('BRONZE')
    expect(tierForTotalXp(99)).toBe('BRONZE')
    expect(tierForTotalXp(100)).toBe('SILVER')
    expect(tierForTotalXp(499)).toBe('SILVER')
    expect(tierForTotalXp(500)).toBe('GOLD')
    expect(tierForTotalXp(1999)).toBe('GOLD')
    expect(tierForTotalXp(2000)).toBe('PLATINUM')
    expect(tierForTotalXp(4999)).toBe('PLATINUM')
    expect(tierForTotalXp(5000)).toBe('DIAMOND')
    expect(tierForTotalXp(100000)).toBe('DIAMOND')
  })
})

describe('currentWeekStartJakarta / previousWeekStartJakarta', () => {
  it('mengembalikan hari Senin WIB dari minggu berjalan', () => {
    // Kamis 13 Agu 2026 WIB (jam 05:00 UTC = 12:00 WIB)
    expect(currentWeekStartJakarta(new Date('2026-08-13T05:00:00Z'))).toBe('2026-08-10')
  })

  it('tetap Senin yang sama meski hari itu sendiri Senin', () => {
    expect(currentWeekStartJakarta(new Date('2026-08-10T05:00:00Z'))).toBe('2026-08-10')
  })

  it('Minggu dianggap penutup minggu sebelumnya (Senin yang sama)', () => {
    expect(currentWeekStartJakarta(new Date('2026-08-16T05:00:00Z'))).toBe('2026-08-10')
  })

  it('previousWeekStartJakarta mundur 7 hari dari currentWeekStartJakarta', () => {
    expect(previousWeekStartJakarta(new Date('2026-08-13T05:00:00Z'))).toBe('2026-08-03')
  })
})

describe('addWeeklyLeagueXp', () => {
  beforeEach(() => vi.clearAllMocks())

  it('increment entri yang sudah ada di minggu berjalan tanpa membuat liga baru', async () => {
    vi.mocked(prisma.weeklyLeagueEntry.findFirst).mockResolvedValue({ id: 'entry-1' } as never)

    await addWeeklyLeagueXp('u1', 10, 50)

    expect(prisma.weeklyLeagueEntry.update).toHaveBeenCalledWith({
      where: { id: 'entry-1' },
      data: { xpGained: { increment: 10 } },
    })
    expect(prisma.weeklyLeague.upsert).not.toHaveBeenCalled()
  })

  it('mengunci tier dari totalXp saat ini kalau belum ada entri minggu ini', async () => {
    vi.mocked(prisma.weeklyLeagueEntry.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.weeklyLeague.upsert).mockResolvedValue({ id: 'league-1' } as never)

    await addWeeklyLeagueXp('u1', 10, 550)

    expect(prisma.weeklyLeague.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ tier: 'GOLD' }) })
    )
    expect(prisma.weeklyLeagueEntry.create).toHaveBeenCalledWith({
      data: { leagueId: 'league-1', userId: 'u1', xpGained: 10 },
    })
  })
})

describe('getWeeklyLeagueForUser', () => {
  beforeEach(() => vi.clearAllMocks())

  it('null jika user belum punya entri liga minggu ini', async () => {
    vi.mocked(prisma.weeklyLeagueEntry.findFirst).mockResolvedValue(null)
    expect(await getWeeklyLeagueForUser('u1')).toBeNull()
  })

  it('mengembalikan entri liga terurut xpGained menurun dengan rank', async () => {
    vi.mocked(prisma.weeklyLeagueEntry.findFirst).mockResolvedValue({
      leagueId: 'league-1',
    } as never)
    vi.mocked(prisma.weeklyLeague.findUniqueOrThrow).mockResolvedValue({
      tier: 'GOLD',
      weekStart: '2026-08-10',
      entries: [
        { userId: 'u1', xpGained: 50, user: { id: 'u1', name: 'A', avatarUrl: null } },
        { userId: 'u2', xpGained: 30, user: { id: 'u2', name: 'B', avatarUrl: null } },
      ],
    } as never)

    const result = await getWeeklyLeagueForUser('u1')

    expect(result).toEqual({
      tier: 'GOLD',
      weekStart: '2026-08-10',
      entries: [
        { userId: 'u1', name: 'A', avatarUrl: null, xpGained: 50, rank: 1 },
        { userId: 'u2', name: 'B', avatarUrl: null, xpGained: 30, rank: 2 },
      ],
    })
  })
})

describe('finalizePreviousWeekRankings', () => {
  beforeEach(() => vi.clearAllMocks())

  it('mengunci rank tiap entri terurut xpGained menurun', async () => {
    vi.mocked(prisma.weeklyLeague.findMany).mockResolvedValue([
      {
        id: 'league-1',
        tier: 'GOLD',
        entries: [
          { id: 'e1', userId: 'u1', xpGained: 50, rank: null },
          { id: 'e2', userId: 'u2', xpGained: 30, rank: null },
        ],
      },
    ] as never)

    const result = await finalizePreviousWeekRankings()

    expect(prisma.weeklyLeagueEntry.update).toHaveBeenNthCalledWith(1, {
      where: { id: 'e1' },
      data: { rank: 1 },
    })
    expect(prisma.weeklyLeagueEntry.update).toHaveBeenNthCalledWith(2, {
      where: { id: 'e2' },
      data: { rank: 2 },
    })
    expect(result).toEqual([
      { userId: 'u1', tier: 'GOLD', rank: 1, xpGained: 50 },
      { userId: 'u2', tier: 'GOLD', rank: 2, xpGained: 30 },
    ])
  })

  it('melewati liga yang entrinya sudah punya rank (idempotent)', async () => {
    vi.mocked(prisma.weeklyLeague.findMany).mockResolvedValue([
      {
        id: 'league-1',
        tier: 'GOLD',
        entries: [{ id: 'e1', userId: 'u1', xpGained: 50, rank: 1 }],
      },
    ] as never)

    const result = await finalizePreviousWeekRankings()

    expect(prisma.weeklyLeagueEntry.update).not.toHaveBeenCalled()
    expect(result).toEqual([])
  })

  it('melewati liga tanpa entri', async () => {
    vi.mocked(prisma.weeklyLeague.findMany).mockResolvedValue([
      { id: 'league-1', tier: 'GOLD', entries: [] },
    ] as never)

    const result = await finalizePreviousWeekRankings()

    expect(result).toEqual([])
  })
})
