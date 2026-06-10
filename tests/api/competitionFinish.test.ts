import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

// ─── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))

vi.mock('@/lib/prisma', () => ({
  default: {
    competition: { findUnique: vi.fn(), update: vi.fn() },
  },
}))

import finishHandler from '@/pages/api/competitions/[id]/finish'
import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeRes(): NextApiResponse & { _status: number; _json: unknown } {
  const res = {
    _status: 0,
    _json: undefined as unknown,
    status(code: number) {
      this._status = code
      return this
    },
    json(data: unknown) {
      this._json = data
      return this
    },
  }
  return res as unknown as NextApiResponse & { _status: number; _json: unknown }
}

function makeReq(query: Record<string, string> = {}, method = 'POST'): NextApiRequest {
  return { method, body: {}, query, headers: {} } as unknown as NextApiRequest
}

const ADMIN_SESSION = { user: { id: 'admin-1', role: 'ADMIN' } }
const USER_SESSION = { user: { id: 'user-1', role: 'USER' } }

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('POST /api/competitions/[id]/finish', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getServerSession).mockResolvedValue(ADMIN_SESSION as never)
  })

  it('menolak method selain POST', async () => {
    const res = makeRes()
    await finishHandler(makeReq({ id: 'comp-1' }, 'GET'), res)
    expect(res._status).toBe(405)
  })

  it('menolak request tanpa sesi login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const res = makeRes()
    await finishHandler(makeReq({ id: 'comp-1' }), res)
    expect(res._status).toBe(401)
  })

  it('menolak user yang bukan admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue(USER_SESSION as never)
    const res = makeRes()
    await finishHandler(makeReq({ id: 'comp-1' }), res)
    expect(res._status).toBe(403)
  })

  it('menolak jika kompetisi tidak ditemukan', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue(null)
    const res = makeRes()
    await finishHandler(makeReq({ id: 'comp-1' }), res)
    expect(res._status).toBe(404)
  })

  it('menolak kompetisi yang masih PENDING', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue({
      id: 'comp-1',
      status: 'PENDING',
    } as never)
    const res = makeRes()
    await finishHandler(makeReq({ id: 'comp-1' }), res)
    expect(res._status).toBe(400)
    expect((res._json as { error: string }).error).toMatch(/sedang berlangsung/)
  })

  it('menolak kompetisi yang sudah FINISHED', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue({
      id: 'comp-1',
      status: 'FINISHED',
    } as never)
    const res = makeRes()
    await finishHandler(makeReq({ id: 'comp-1' }), res)
    expect(res._status).toBe(400)
  })

  it('menyelesaikan kompetisi IN_PROGRESS dengan sukses', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue({
      id: 'comp-1',
      status: 'IN_PROGRESS',
    } as never)
    vi.mocked(prisma.competition.update).mockResolvedValue({
      id: 'comp-1',
      status: 'FINISHED',
    } as never)

    const res = makeRes()
    await finishHandler(makeReq({ id: 'comp-1' }), res)

    expect(res._status).toBe(200)
    expect(prisma.competition.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'comp-1' }, data: { status: 'FINISHED' } })
    )
    expect((res._json as { data: { message: string } }).data.message).toMatch(
      /berhasil diselesaikan/
    )
  })
})
