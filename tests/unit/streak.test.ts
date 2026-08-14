import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/prisma', () => ({
  default: {
    streak: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}))
vi.mock('@/lib/xp', () => ({
  awardXp: vi.fn().mockResolvedValue(0),
}))

import prisma from '@/lib/prisma'
import { awardXp } from '@/lib/xp'
import { jakartaDateString, yesterdayJakartaDateString, recordDailyActivity } from '@/lib/streak'

describe('jakartaDateString', () => {
  it('mengonversi ke tanggal WIB (UTC+7), melewati batas hari UTC', () => {
    // 17:30 UTC 1 Agu = 00:30 WIB 2 Agu — beda tanggal dari UTC mentah
    expect(jakartaDateString(new Date('2026-08-01T17:30:00Z'))).toBe('2026-08-02')
    expect(jakartaDateString(new Date('2026-08-01T16:00:00Z'))).toBe('2026-08-01')
  })

  it('yesterdayJakartaDateString mengembalikan satu hari sebelumnya di WIB', () => {
    expect(yesterdayJakartaDateString(new Date('2026-08-02T01:00:00Z'))).toBe('2026-08-01')
  })
})

describe('recordDailyActivity', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-02T05:00:00Z')) // 12:00 WIB, 2 Agu 2026
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('membuat streak baru (currentStreak=1) untuk user yang belum pernah main', async () => {
    vi.mocked(prisma.streak.findUnique).mockResolvedValue(null)
    vi.mocked(prisma.streak.create).mockResolvedValue({ currentStreak: 1 } as never)

    const result = await recordDailyActivity('u1')

    expect(result).toEqual({ currentStreak: 1, isNewDay: true })
    expect(prisma.streak.create).toHaveBeenCalledWith({
      data: { userId: 'u1', currentStreak: 1, longestStreak: 1, lastActiveDate: '2026-08-02' },
    })
  })

  it('tidak melakukan apa-apa jika sudah tercatat main hari ini', async () => {
    vi.mocked(prisma.streak.findUnique).mockResolvedValue({
      currentStreak: 3,
      longestStreak: 5,
      lastActiveDate: '2026-08-02',
    } as never)

    const result = await recordDailyActivity('u1')

    expect(result).toEqual({ currentStreak: 3, isNewDay: false })
    expect(prisma.streak.update).not.toHaveBeenCalled()
  })

  it('menambah currentStreak jika main hari berturut-turut', async () => {
    vi.mocked(prisma.streak.findUnique).mockResolvedValue({
      currentStreak: 3,
      longestStreak: 5,
      lastActiveDate: '2026-08-01',
    } as never)
    vi.mocked(prisma.streak.update).mockResolvedValue({ currentStreak: 4 } as never)

    const result = await recordDailyActivity('u1')

    expect(result).toEqual({ currentStreak: 4, isNewDay: true })
    expect(prisma.streak.update).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      data: { currentStreak: 4, longestStreak: 5, lastActiveDate: '2026-08-02' },
    })
  })

  it('reset currentStreak ke 1 jika ada hari yang terlewat', async () => {
    vi.mocked(prisma.streak.findUnique).mockResolvedValue({
      currentStreak: 6,
      longestStreak: 6,
      lastActiveDate: '2026-07-30',
    } as never)
    vi.mocked(prisma.streak.update).mockResolvedValue({ currentStreak: 1 } as never)

    const result = await recordDailyActivity('u1')

    expect(result).toEqual({ currentStreak: 1, isNewDay: true })
    expect(prisma.streak.update).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      data: { currentStreak: 1, longestStreak: 6, lastActiveDate: '2026-08-02' },
    })
  })

  it('longestStreak tidak pernah turun meski currentStreak masih di bawahnya', async () => {
    vi.mocked(prisma.streak.findUnique).mockResolvedValue({
      currentStreak: 2,
      longestStreak: 10,
      lastActiveDate: '2026-08-01',
    } as never)
    vi.mocked(prisma.streak.update).mockResolvedValue({} as never)

    await recordDailyActivity('u1')

    expect(prisma.streak.update).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      data: { currentStreak: 3, longestStreak: 10, lastActiveDate: '2026-08-02' },
    })
  })

  it('streak wager menang: main tepat waktu -> refund 2x lewat awardXp, field wager direset', async () => {
    vi.mocked(prisma.streak.findUnique).mockResolvedValue({
      currentStreak: 3,
      longestStreak: 5,
      lastActiveDate: '2026-08-01',
      wagerXp: 15,
    } as never)
    vi.mocked(prisma.streak.update).mockResolvedValue({ currentStreak: 4 } as never)

    const result = await recordDailyActivity('u1')

    expect(awardXp).toHaveBeenCalledWith('u1', 'STREAK_WAGER_WON', 30)
    expect(prisma.streak.update).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      data: {
        currentStreak: 4,
        longestStreak: 5,
        lastActiveDate: '2026-08-02',
        wagerXp: null,
        wagerDate: null,
      },
    })
    expect(result).toEqual({ currentStreak: 4, isNewDay: true, wagerResult: 'WON' })
  })

  it('streak wager kalah: hari terlewat -> tidak ada refund, field wager tetap direset', async () => {
    vi.mocked(prisma.streak.findUnique).mockResolvedValue({
      currentStreak: 6,
      longestStreak: 6,
      lastActiveDate: '2026-07-30',
      wagerXp: 15,
    } as never)
    vi.mocked(prisma.streak.update).mockResolvedValue({ currentStreak: 1 } as never)

    const result = await recordDailyActivity('u1')

    expect(awardXp).not.toHaveBeenCalled()
    expect(prisma.streak.update).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      data: {
        currentStreak: 1,
        longestStreak: 6,
        lastActiveDate: '2026-08-02',
        wagerXp: null,
        wagerDate: null,
      },
    })
    expect(result).toEqual({ currentStreak: 1, isNewDay: true, wagerResult: 'LOST' })
  })
})
