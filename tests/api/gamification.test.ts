import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/rateLimit', () => ({
  rateLimit: vi.fn().mockResolvedValue({ success: true, remaining: 10, resetAt: Date.now() }),
}))
vi.mock('@/lib/xp', () => ({ awardXp: vi.fn().mockResolvedValue(0) }))
vi.mock('@/lib/league', () => ({ getWeeklyLeagueForUser: vi.fn() }))
vi.mock('@/lib/achievements', () => ({ getAchievementsForUser: vi.fn() }))
vi.mock('@/lib/prisma', () => ({
  default: {
    streak: { findUnique: vi.fn(), update: vi.fn() },
    userXp: { findUnique: vi.fn() },
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import { rateLimit } from '@/lib/rateLimit'
import { awardXp } from '@/lib/xp'
import { getWeeklyLeagueForUser } from '@/lib/league'
import { getAchievementsForUser } from '@/lib/achievements'
import leaguesHandler from '@/pages/api/gamification/leagues'
import achievementsHandler from '@/pages/api/gamification/achievements'
import streakWagerHandler from '@/pages/api/gamification/streak-wager'

const makeReqRes = (method: string, body?: unknown) => {
  const req = { method, query: {}, body: body ?? {}, headers: {} } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as NextApiResponse
  return { req, res }
}

const SESSION_USER = { id: 'u1', name: 'Budi', role: 'USER' }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(rateLimit).mockResolvedValue({ success: true, remaining: 10, resetAt: Date.now() })
})

describe('GET /api/gamification/leagues', () => {
  it('401 tanpa session', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null as never)
    const { req, res } = makeReqRes('GET')
    await leaguesHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('mengembalikan data liga dari getWeeklyLeagueForUser', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(getWeeklyLeagueForUser).mockResolvedValue({
      tier: 'GOLD',
      weekStart: '2026-08-10',
      entries: [],
    } as never)

    const { req, res } = makeReqRes('GET')
    await leaguesHandler(req, res)

    expect(getWeeklyLeagueForUser).toHaveBeenCalledWith('u1')
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({
      data: { tier: 'GOLD', weekStart: '2026-08-10', entries: [] },
    })
  })
})

describe('GET /api/gamification/achievements', () => {
  it('401 tanpa session', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null as never)
    const { req, res } = makeReqRes('GET')
    await achievementsHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('mengembalikan data dari getAchievementsForUser', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(getAchievementsForUser).mockResolvedValue([
      { key: 'FIRST_QUIZ', name: 'x', description: 'y', icon: '🎯', unlockedAt: null },
    ] as never)

    const { req, res } = makeReqRes('GET')
    await achievementsHandler(req, res)

    expect(getAchievementsForUser).toHaveBeenCalledWith('u1')
    expect(res.status).toHaveBeenCalledWith(200)
  })
})

describe('POST /api/gamification/streak-wager', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-14T05:00:00Z')) // 12:00 WIB, 14 Agu 2026
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
  })

  afterEach(() => vi.useRealTimers())

  it('400 kalau streak tidak sedang berisiko (sudah main hari ini)', async () => {
    vi.mocked(prisma.streak.findUnique).mockResolvedValue({
      currentStreak: 3,
      lastActiveDate: '2026-08-14',
      wagerXp: null,
    } as never)
    vi.mocked(prisma.userXp.findUnique).mockResolvedValue({ totalXp: 100 } as never)

    const { req, res } = makeReqRes('POST', { amount: 20 })
    await streakWagerHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
    expect(awardXp).not.toHaveBeenCalled()
  })

  it('409 kalau sudah ada wager aktif', async () => {
    vi.mocked(prisma.streak.findUnique).mockResolvedValue({
      currentStreak: 3,
      lastActiveDate: '2026-08-13',
      wagerXp: 10,
    } as never)
    vi.mocked(prisma.userXp.findUnique).mockResolvedValue({ totalXp: 100 } as never)

    const { req, res } = makeReqRes('POST', { amount: 20 })
    await streakWagerHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(409)
  })

  it('400 kalau XP tidak cukup', async () => {
    vi.mocked(prisma.streak.findUnique).mockResolvedValue({
      currentStreak: 3,
      lastActiveDate: '2026-08-13',
      wagerXp: null,
    } as never)
    vi.mocked(prisma.userXp.findUnique).mockResolvedValue({ totalXp: 5 } as never)

    const { req, res } = makeReqRes('POST', { amount: 20 })
    await streakWagerHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
    expect(awardXp).not.toHaveBeenCalled()
  })

  it('memasang wager: debit XP negatif via awardXp + set wagerXp/wagerDate', async () => {
    vi.mocked(prisma.streak.findUnique).mockResolvedValue({
      currentStreak: 3,
      lastActiveDate: '2026-08-13',
      wagerXp: null,
    } as never)
    vi.mocked(prisma.userXp.findUnique).mockResolvedValue({ totalXp: 100 } as never)

    const { req, res } = makeReqRes('POST', { amount: 20 })
    await streakWagerHandler(req, res)

    expect(awardXp).toHaveBeenCalledWith('u1', 'STREAK_WAGER_PLACED', -20)
    expect(prisma.streak.update).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      data: { wagerXp: 20, wagerDate: '2026-08-14' },
    })
    expect(res.status).toHaveBeenCalledWith(200)
  })
})
