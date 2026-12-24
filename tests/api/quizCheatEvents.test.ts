import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/rateLimit', () => ({
  rateLimit: vi.fn().mockResolvedValue({ success: true, remaining: 10, resetAt: Date.now() }),
}))
vi.mock('@/lib/prisma', () => ({
  default: {
    match: { findUnique: vi.fn() },
    antiCheatEvent: { createMany: vi.fn() },
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import { rateLimit } from '@/lib/rateLimit'
import eventsHandler from '@/pages/api/competitions/[id]/matches/[matchId]/cheat-events'

const makeReqRes = (query: Record<string, string>, body?: unknown) => {
  const req = { method: 'POST', query, body: body ?? {} } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as NextApiResponse
  return { req, res }
}

const SESSION_USER = { id: 'user-1', role: 'USER' }

const BASE_MATCH = {
  competitionId: 'comp-1',
  status: 'IN_PROGRESS',
  competition: { type: 'QUIZ' },
  participant1: { userId: 'user-1' },
  participant2: { userId: 'user-2' },
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(rateLimit).mockResolvedValue({ success: true, remaining: 10, resetAt: Date.now() })
})

describe('POST /api/competitions/[id]/matches/[matchId]/cheat-events', () => {
  it('menolak tanpa login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null as never)
    const { req, res } = makeReqRes({ id: 'comp-1', matchId: 'match-1' })
    await eventsHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('mengembalikan 429 jika rate limit terlampaui', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(rateLimit).mockResolvedValue({ success: false, remaining: 0, resetAt: Date.now() })

    const { req, res } = makeReqRes(
      { id: 'comp-1', matchId: 'match-1' },
      { events: [{ type: 'TAB_SWITCH', occurredAt: new Date().toISOString() }] }
    )
    await eventsHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(429)
    expect(prisma.antiCheatEvent.createMany).not.toHaveBeenCalled()
  })

  it('menolak body kosong (validasi Zod)', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes({ id: 'comp-1', matchId: 'match-1' }, { events: [] })
    await eventsHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('mengembalikan 404 jika match bukan milik kompetisi ini', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.match.findUnique).mockResolvedValue({
      ...BASE_MATCH,
      competitionId: 'comp-lain',
    } as never)

    const { req, res } = makeReqRes(
      { id: 'comp-1', matchId: 'match-1' },
      { events: [{ type: 'TAB_SWITCH', occurredAt: new Date().toISOString() }] }
    )
    await eventsHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(404)
  })

  it('mengembalikan 404 jika kompetisi bukan tipe QUIZ', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.match.findUnique).mockResolvedValue({
      ...BASE_MATCH,
      competition: { type: 'INDIVIDUAL' },
    } as never)

    const { req, res } = makeReqRes(
      { id: 'comp-1', matchId: 'match-1' },
      { events: [{ type: 'TAB_SWITCH', occurredAt: new Date().toISOString() }] }
    )
    await eventsHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(404)
  })

  it('menolak user yang bukan peserta match', async () => {
    vi.mocked(getServerSession).mockResolvedValue({
      user: { id: 'user-lain', role: 'USER' },
    } as never)
    vi.mocked(prisma.match.findUnique).mockResolvedValue(BASE_MATCH as never)

    const { req, res } = makeReqRes(
      { id: 'comp-1', matchId: 'match-1' },
      { events: [{ type: 'TAB_SWITCH', occurredAt: new Date().toISOString() }] }
    )
    await eventsHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('mendiamkan (accepted: 0) event untuk match yang sudah selesai', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.match.findUnique).mockResolvedValue({
      ...BASE_MATCH,
      status: 'FINISHED',
    } as never)

    const { req, res } = makeReqRes(
      { id: 'comp-1', matchId: 'match-1' },
      { events: [{ type: 'TAB_SWITCH', occurredAt: new Date().toISOString() }] }
    )
    await eventsHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ data: { accepted: 0 } })
    expect(prisma.antiCheatEvent.createMany).not.toHaveBeenCalled()
  })

  it('menyimpan batch event untuk peserta match yang masih berlangsung', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.match.findUnique).mockResolvedValue(BASE_MATCH as never)

    const events = [
      { type: 'TAB_SWITCH', occurredAt: new Date().toISOString() },
      { type: 'COPY_ATTEMPT', occurredAt: new Date().toISOString() },
    ]
    const { req, res } = makeReqRes({ id: 'comp-1', matchId: 'match-1' }, { events })
    await eventsHandler(req, res)

    expect(prisma.antiCheatEvent.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          competitionId: 'comp-1',
          matchId: 'match-1',
          userId: 'user-1',
          type: 'TAB_SWITCH',
        }),
        expect.objectContaining({
          competitionId: 'comp-1',
          matchId: 'match-1',
          userId: 'user-1',
          type: 'COPY_ATTEMPT',
        }),
      ],
    })
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ data: { accepted: 2 } })
  })

  it('menerima peserta kedua (participant2) juga', async () => {
    vi.mocked(getServerSession).mockResolvedValue({
      user: { id: 'user-2', role: 'USER' },
    } as never)
    vi.mocked(prisma.match.findUnique).mockResolvedValue(BASE_MATCH as never)

    const { req, res } = makeReqRes(
      { id: 'comp-1', matchId: 'match-1' },
      { events: [{ type: 'WINDOW_BLUR', occurredAt: new Date().toISOString() }] }
    )
    await eventsHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(prisma.antiCheatEvent.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ userId: 'user-2' })],
    })
  })
})
