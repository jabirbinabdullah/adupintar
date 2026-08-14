import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { NextApiRequest } from 'next'

vi.mock('@/lib/notifications', () => ({
  createNotifications: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/lib/league', () => ({
  finalizePreviousWeekRankings: vi.fn(),
  TIER_LABEL: {
    BRONZE: 'Perunggu',
    SILVER: 'Perak',
    GOLD: 'Emas',
    PLATINUM: 'Platina',
    DIAMOND: 'Berlian',
  },
}))

import handler from '@/pages/api/cron/league-finalize'
import { createNotifications } from '@/lib/notifications'
import { finalizePreviousWeekRankings } from '@/lib/league'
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

describe('/api/cron/league-finalize', () => {
  const ORIGINAL_SECRET = process.env.CRON_SECRET

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.CRON_SECRET = 'test-secret'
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

  it('mengirim LEAGUE_RESULT ke tiap entri liga yang difinalisasi', async () => {
    vi.mocked(finalizePreviousWeekRankings).mockResolvedValue([
      { userId: 'u1', tier: 'GOLD', rank: 1, xpGained: 120 },
      { userId: 'u2', tier: 'GOLD', rank: 2, xpGained: 80 },
      { userId: 'u3', tier: 'SILVER', rank: 1, xpGained: 40 },
    ] as never)

    const res = makeRes()
    await handler(makeReq({ authorization: 'Bearer test-secret' }), res)

    expect(res._status).toBe(200)
    expect(res._json).toEqual({ data: { entriesFinalized: 3, leaguesFinalized: 2 } })
    expect(createNotifications).toHaveBeenCalledTimes(3)
    expect(createNotifications).toHaveBeenNthCalledWith(
      1,
      ['u1'],
      'LEAGUE_RESULT',
      expect.stringContaining('Emas'),
      undefined,
      '/leaderboard'
    )
    expect(createNotifications).toHaveBeenNthCalledWith(
      1,
      ['u1'],
      'LEAGUE_RESULT',
      expect.stringContaining('#1'),
      undefined,
      '/leaderboard'
    )
  })

  it('tidak mengirim notifikasi apa pun kalau tidak ada liga yang difinalisasi', async () => {
    vi.mocked(finalizePreviousWeekRankings).mockResolvedValue([])

    const res = makeRes()
    await handler(makeReq({ authorization: 'Bearer test-secret' }), res)

    expect(res._status).toBe(200)
    expect(res._json).toEqual({ data: { entriesFinalized: 0, leaguesFinalized: 0 } })
    expect(createNotifications).not.toHaveBeenCalled()
  })
})
