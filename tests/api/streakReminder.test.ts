import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { NextApiRequest } from 'next'

vi.mock('@/lib/notifications', () => ({
  createNotifications: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/lib/prisma', () => ({
  default: {
    streak: { findMany: vi.fn() },
  },
}))

import handler from '@/pages/api/cron/streak-reminder'
import prisma from '@/lib/prisma'
import { createNotifications } from '@/lib/notifications'
import { yesterdayJakartaDateString } from '@/lib/streak'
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

describe('/api/cron/streak-reminder', () => {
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

  it('menolak request meski header cocok literal "Bearer undefined" saat CRON_SECRET belum di-set', async () => {
    delete process.env.CRON_SECRET
    const res = makeRes()
    await handler(makeReq({ authorization: 'Bearer undefined' }), res)
    expect(res._status).toBe(401)
  })

  it('mengirim STREAK_REMINDER ke user yang streak-nya berisiko hilang hari ini', async () => {
    vi.mocked(prisma.streak.findMany).mockResolvedValue([
      { userId: 'u1' },
      { userId: 'u2' },
    ] as never)

    const res = makeRes()
    await handler(makeReq({ authorization: 'Bearer test-secret' }), res)

    expect(res._status).toBe(200)
    expect(prisma.streak.findMany).toHaveBeenCalledWith({
      where: { lastActiveDate: yesterdayJakartaDateString(), currentStreak: { gt: 0 } },
      select: { userId: true },
    })
    expect(createNotifications).toHaveBeenCalledWith(
      ['u1', 'u2'],
      'STREAK_REMINDER',
      expect.any(String),
      undefined
    )
  })
})
