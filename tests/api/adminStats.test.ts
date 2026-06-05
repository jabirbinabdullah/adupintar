import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  default: {
    user:         { count: vi.fn() },
    competition:  { count: vi.fn() },
    match:        { count: vi.fn(), findMany: vi.fn() },
    registration: { count: vi.fn() },
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import handler from '@/pages/api/admin/stats'

const makeReqRes = (method = 'GET') => {
  const req = { method } as unknown as NextApiRequest
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as unknown as NextApiResponse
  return { req, res }
}

const SESSION_USER  = { id: 'user-1', role: 'USER'  }
const SESSION_ADMIN = { id: 'admin-1', role: 'ADMIN' }

describe('GET /api/admin/stats', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('mengembalikan 405 untuk POST', async () => {
    const { req, res } = makeReqRes('POST')
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(405)
  })

  it('mengembalikan 403 jika tidak login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const { req, res } = makeReqRes()
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('mengembalikan 403 jika bukan admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes()
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('mengembalikan 200 dengan semua metrik untuk admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.user.count).mockResolvedValue(4)
    vi.mocked(prisma.competition.count)
      .mockResolvedValueOnce(3)   // total
      .mockResolvedValueOnce(2)   // active (IN_PROGRESS)
    vi.mocked(prisma.match.count)
      .mockResolvedValueOnce(5)   // total
      .mockResolvedValueOnce(3)   // finished
    vi.mocked(prisma.registration.count).mockResolvedValue(6)
    vi.mocked(prisma.match.findMany).mockResolvedValue([])

    const { req, res } = makeReqRes()
    await handler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    const json = vi.mocked(res.json).mock.calls[0][0]
    expect(json.data).toMatchObject({
      totalUsers:         4,
      totalCompetitions:  3,
      activeCompetitions: 2,
      totalMatches:       5,
      finishedMatches:    3,
      totalRegistrations: 6,
    })
    expect(json.data.matchChart).toHaveLength(7) // 7 hari terakhir
  })

  it('matchChart berisi 7 entri dengan label hari yang benar', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.user.count).mockResolvedValue(1)
    vi.mocked(prisma.competition.count).mockResolvedValue(0)
    vi.mocked(prisma.match.count).mockResolvedValue(0)
    vi.mocked(prisma.registration.count).mockResolvedValue(0)
    vi.mocked(prisma.match.findMany).mockResolvedValue([])

    const { req, res } = makeReqRes()
    await handler(req, res)

    const { matchChart } = vi.mocked(res.json).mock.calls[0][0].data
    expect(matchChart).toHaveLength(7)
    matchChart.forEach((entry: { hari: string; jumlah: number }) => {
      expect(entry).toHaveProperty('hari')
      expect(entry).toHaveProperty('jumlah')
      expect(typeof entry.jumlah).toBe('number')
    })
  })

  it('menghitung match per hari dengan benar dari data recentMatches', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.user.count).mockResolvedValue(1)
    vi.mocked(prisma.competition.count).mockResolvedValue(0)
    vi.mocked(prisma.match.count).mockResolvedValue(2)
    vi.mocked(prisma.registration.count).mockResolvedValue(0)

    // Simulasi 2 match hari ini
    const today = new Date()
    vi.mocked(prisma.match.findMany).mockResolvedValue([
      { createdAt: today },
      { createdAt: today },
    ] as never)

    const { req, res } = makeReqRes()
    await handler(req, res)

    const { matchChart } = vi.mocked(res.json).mock.calls[0][0].data
    const todayKey = today.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })
    const todayEntry = matchChart.find((e: { hari: string }) => e.hari === todayKey)
    expect(todayEntry?.jumlah).toBe(2)
  })
})
