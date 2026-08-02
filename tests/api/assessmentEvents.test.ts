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
    assessmentAttempt: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn() },
    assessmentAnswer: { findMany: vi.fn() },
    assessmentQuestion: { findMany: vi.fn() },
    antiCheatEvent: { createMany: vi.fn() },
    $transaction: vi.fn(),
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import { rateLimit } from '@/lib/rateLimit'
import eventsHandler from '@/pages/api/assessments/attempts/[attemptId]/events'

const makeReqRes = (query: Record<string, string>, body?: unknown) => {
  const req = { method: 'POST', query, body: body ?? {} } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as NextApiResponse
  return { req, res }
}

const SESSION_USER = { id: 'user-1', role: 'USER' }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: unknown) => {
    return (fn as (tx: typeof prisma) => unknown)(prisma)
  })
  vi.mocked(rateLimit).mockResolvedValue({ success: true, remaining: 10, resetAt: Date.now() })
})

describe('POST /api/assessments/attempts/[attemptId]/events', () => {
  it('mengembalikan 429 jika rate limit terlampaui', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(rateLimit).mockResolvedValue({ success: false, remaining: 0, resetAt: Date.now() })

    const { req, res } = makeReqRes(
      { attemptId: 'att-1' },
      { events: [{ type: 'TAB_SWITCH', occurredAt: new Date().toISOString() }] }
    )
    await eventsHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(429)
    expect(prisma.antiCheatEvent.createMany).not.toHaveBeenCalled()
  })

  it('menolak akses attempt milik user lain', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.assessmentAttempt.findUnique).mockResolvedValue({
      id: 'att-1',
      userId: 'user-lain',
      status: 'IN_PROGRESS',
      expiresAt: new Date(Date.now() + 60_000),
    } as never)

    const { req, res } = makeReqRes(
      { attemptId: 'att-1' },
      { events: [{ type: 'TAB_SWITCH', occurredAt: new Date().toISOString() }] }
    )
    await eventsHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('mendiamkan (accepted: 0) event untuk attempt yang sudah final', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.assessmentAttempt.findUnique).mockResolvedValue({
      id: 'att-1',
      userId: 'user-1',
      status: 'SUBMITTED',
      expiresAt: new Date(Date.now() + 60_000),
    } as never)

    const { req, res } = makeReqRes(
      { attemptId: 'att-1' },
      { events: [{ type: 'TAB_SWITCH', occurredAt: new Date().toISOString() }] }
    )
    await eventsHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ data: { accepted: 0 } })
    expect(prisma.antiCheatEvent.createMany).not.toHaveBeenCalled()
  })

  it('menyimpan batch event untuk attempt yang masih berjalan', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.assessmentAttempt.findUnique).mockResolvedValue({
      id: 'att-1',
      userId: 'user-1',
      status: 'IN_PROGRESS',
      expiresAt: new Date(Date.now() + 60_000),
    } as never)

    const events = [
      { type: 'TAB_SWITCH', occurredAt: new Date().toISOString() },
      { type: 'COPY_ATTEMPT', occurredAt: new Date().toISOString() },
    ]
    const { req, res } = makeReqRes({ attemptId: 'att-1' }, { events })
    await eventsHandler(req, res)

    expect(prisma.antiCheatEvent.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ attemptId: 'att-1', type: 'TAB_SWITCH' }),
        expect.objectContaining({ attemptId: 'att-1', type: 'COPY_ATTEMPT' }),
      ],
    })
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ data: { accepted: 2 } })
  })

  it('menolak body kosong (validasi Zod)', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes({ attemptId: 'att-1' }, { events: [] })
    await eventsHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
  })
})
