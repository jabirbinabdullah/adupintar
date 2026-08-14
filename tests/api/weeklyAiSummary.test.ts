import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { NextApiRequest } from 'next'

vi.mock('@/lib/notifications', () => ({
  createNotifications: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/lib/ai', () => ({
  generateWeeklySummary: vi.fn(),
}))
vi.mock('@/lib/recommendations', () => ({
  getPracticeRecommendations: vi.fn().mockResolvedValue([]),
}))
vi.mock('@/lib/prisma', () => ({
  default: {
    user: { findMany: vi.fn() },
    quizResult: { findMany: vi.fn() },
    xpLog: { findMany: vi.fn() },
    streak: { findUnique: vi.fn() },
  },
}))

import handler from '@/pages/api/cron/weekly-ai-summary'
import prisma from '@/lib/prisma'
import { createNotifications } from '@/lib/notifications'
import { generateWeeklySummary } from '@/lib/ai'
import { getPracticeRecommendations } from '@/lib/recommendations'
import type { NextApiResponseServerIO } from '@/pages/api/socket'

function makeRes(): NextApiResponseServerIO & { _status: number; _json: unknown } {
  const res = {
    _status: 0,
    _json: undefined as unknown,
    socket: null,
    status(code: number) {
      this._status = code
      return this
    },
    json(data: unknown) {
      this._json = data
      return this
    },
  }
  return res as unknown as NextApiResponseServerIO & { _status: number; _json: unknown }
}

function makeReq(headers: Record<string, string> = {}, method = 'GET'): NextApiRequest {
  return { method, headers, query: {} } as unknown as NextApiRequest
}

describe('/api/cron/weekly-ai-summary', () => {
  const ORIGINAL_SECRET = process.env.CRON_SECRET

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.CRON_SECRET = 'test-secret'
    vi.mocked(getPracticeRecommendations).mockResolvedValue([])
    vi.mocked(prisma.streak.findUnique).mockResolvedValue({ currentStreak: 2 } as never)
  })

  afterEach(() => {
    process.env.CRON_SECRET = ORIGINAL_SECRET
  })

  it('menolak method selain GET/POST', async () => {
    const res = makeRes()
    await handler(makeReq({ authorization: 'Bearer test-secret' }, 'PUT'), res)
    expect(res._status).toBe(405)
  })

  it('menolak request tanpa header Authorization yang cocok', async () => {
    const res = makeRes()
    await handler(makeReq({ authorization: 'Bearer salah' }), res)
    expect(res._status).toBe(401)
  })

  it('skip user yang tidak ada aktivitas kuis minggu ini', async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: 'u1', name: 'Budi' }] as never)
    vi.mocked(prisma.quizResult.findMany).mockResolvedValue([])

    const res = makeRes()
    await handler(makeReq({ authorization: 'Bearer test-secret' }), res)

    expect(res._status).toBe(200)
    expect(generateWeeklySummary).not.toHaveBeenCalled()
    expect(createNotifications).not.toHaveBeenCalled()
    expect(res._json).toEqual({ data: { sentCount: 0, eligibleUsers: 1 } })
  })

  it('generate & kirim ringkasan untuk user aktif, hitung stats dengan benar', async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: 'u1', name: 'Budi' }] as never)
    vi.mocked(prisma.quizResult.findMany).mockResolvedValue([{ score: 50 }, { score: 30 }] as never)
    vi.mocked(prisma.xpLog.findMany).mockResolvedValue([{ amount: 20 }, { amount: 10 }] as never)
    vi.mocked(prisma.streak.findUnique).mockResolvedValue({ currentStreak: 5 } as never)
    vi.mocked(getPracticeRecommendations).mockResolvedValue([
      {
        categoryId: 'c1',
        categoryName: 'Sejarah',
        icon: '📚',
        color: '#fff',
        wrongCount: 3,
        totalCount: 5,
        wrongRate: 0.6,
      },
    ] as never)
    vi.mocked(generateWeeklySummary).mockResolvedValue('Minggu yang hebat, Budi!')

    const res = makeRes()
    await handler(makeReq({ authorization: 'Bearer test-secret' }), res)

    expect(generateWeeklySummary).toHaveBeenCalledWith({
      displayName: 'Budi',
      quizzesPlayed: 2,
      totalScore: 80,
      xpGained: 30,
      currentStreak: 5,
      weakestCategory: 'Sejarah',
    })
    expect(createNotifications).toHaveBeenCalledWith(
      ['u1'],
      'WEEKLY_AI_SUMMARY',
      'Minggu yang hebat, Budi!',
      undefined,
      '/profile'
    )
    expect(res._status).toBe(200)
    expect(res._json).toEqual({ data: { sentCount: 1, eligibleUsers: 1 } })
  })

  it('lanjut ke user berikutnya kalau generateWeeklySummary gagal untuk satu user', async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { id: 'u1', name: 'Budi' },
      { id: 'u2', name: 'Ani' },
    ] as never)
    vi.mocked(prisma.quizResult.findMany).mockResolvedValue([{ score: 10 }] as never)
    vi.mocked(prisma.xpLog.findMany).mockResolvedValue([] as never)
    vi.mocked(generateWeeklySummary)
      .mockRejectedValueOnce(new Error('DeepSeek down'))
      .mockResolvedValueOnce('Semangat terus, Ani!')

    const res = makeRes()
    await handler(makeReq({ authorization: 'Bearer test-secret' }), res)

    expect(res._status).toBe(200)
    expect(res._json).toEqual({ data: { sentCount: 1, eligibleUsers: 2 } })
    expect(createNotifications).toHaveBeenCalledTimes(1)
    expect(createNotifications).toHaveBeenCalledWith(
      ['u2'],
      'WEEKLY_AI_SUMMARY',
      'Semangat terus, Ani!',
      undefined,
      '/profile'
    )
  })
})
