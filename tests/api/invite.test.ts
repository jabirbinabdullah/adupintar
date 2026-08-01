import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

// ─── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/email', () => ({ sendInvitationEmail: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/activity', () => ({ recordActivity: vi.fn().mockResolvedValue(undefined) }))

vi.mock('@/lib/prisma', () => ({
  default: {
    registration: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    competition: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
    invitation: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}))

import sendInviteHandler from '@/pages/api/competitions/[id]/invite'
import acceptInviteHandler from '@/pages/api/invite/[token]/accept'
import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import { sendInvitationEmail } from '@/lib/email'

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

function makeReq(
  body: unknown,
  query: Record<string, string> = {},
  method = 'POST'
): NextApiRequest {
  return { method, body, query, headers: {} } as unknown as NextApiRequest
}

const PENDING_COMPETITION = {
  id: 'comp-1',
  name: 'Olimpiade Sains',
  type: 'INDIVIDUAL',
  status: 'PENDING',
}

const ADMIN_SESSION = {
  user: { id: 'admin-1', role: 'ADMIN', email: 'admin@test.com', name: 'Admin' },
}

const USER_SESSION = {
  user: { id: 'user-1', role: 'USER', email: 'peserta@test.com', name: 'Peserta' },
}

// ─── POST /api/competitions/[id]/invite ───────────────────────────────────────

describe('POST /api/competitions/[id]/invite', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getServerSession).mockResolvedValue(ADMIN_SESSION as never)
    vi.mocked(prisma.competition.findUnique).mockResolvedValue(PENDING_COMPETITION as never)
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null) // email belum terdaftar
    vi.mocked(prisma.invitation.findFirst).mockResolvedValue(null) // belum ada undangan aktif
    vi.mocked(prisma.invitation.create).mockResolvedValue({
      token: 'tok-abc',
      invitedBy: { name: 'Admin' },
    } as never)
  })

  it('menolak method selain POST', async () => {
    const res = makeRes()
    await sendInviteHandler(makeReq({}, { id: 'comp-1' }, 'GET'), res)
    expect(res._status).toBe(405)
  })

  it('menolak request tanpa sesi login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const res = makeRes()
    await sendInviteHandler(makeReq({ email: 'test@x.com' }, { id: 'comp-1' }), res)
    expect(res._status).toBe(401)
  })

  it('menolak user biasa yang bukan peserta kompetisi', async () => {
    vi.mocked(getServerSession).mockResolvedValue(USER_SESSION as never)
    vi.mocked(prisma.registration.findFirst).mockResolvedValue(null)
    const res = makeRes()
    await sendInviteHandler(makeReq({ email: 'x@test.com' }, { id: 'comp-1' }), res)
    expect(res._status).toBe(403)
  })

  it('mengizinkan peserta terdaftar untuk mengundang', async () => {
    vi.mocked(getServerSession).mockResolvedValue(USER_SESSION as never)
    vi.mocked(prisma.registration.findFirst).mockResolvedValue({ id: 'reg-1' } as never)
    const res = makeRes()
    await sendInviteHandler(makeReq({ email: 'baru@test.com' }, { id: 'comp-1' }), res)
    expect(res._status).toBe(201)
  })

  it('menolak email format tidak valid', async () => {
    const res = makeRes()
    await sendInviteHandler(makeReq({ email: 'bukan-email' }, { id: 'comp-1' }), res)
    expect(res._status).toBe(400)
    expect((res._json as { error: string }).error).toMatch(/email/i)
  })

  it('menolak jika kompetisi tidak ditemukan', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue(null)
    const res = makeRes()
    await sendInviteHandler(makeReq({ email: 'x@test.com' }, { id: 'comp-1' }), res)
    expect(res._status).toBe(404)
  })

  it('menolak jika kompetisi bukan PENDING', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue({
      ...PENDING_COMPETITION,
      status: 'ACTIVE',
    } as never)
    const res = makeRes()
    await sendInviteHandler(makeReq({ email: 'x@test.com' }, { id: 'comp-1' }), res)
    expect(res._status).toBe(400)
    expect((res._json as { error: string }).error).toMatch(/PENDING/i)
  })

  it('menolak jika email sudah terdaftar di kompetisi', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 'existing-user' } as never)
    vi.mocked(prisma.registration.findFirst).mockResolvedValue({ id: 'reg-x' } as never)
    const res = makeRes()
    await sendInviteHandler(makeReq({ email: 'existing@test.com' }, { id: 'comp-1' }), res)
    expect(res._status).toBe(400)
    expect((res._json as { error: string }).error).toMatch(/sudah terdaftar/i)
  })

  it('menolak jika undangan aktif sudah ada untuk email tersebut', async () => {
    vi.mocked(prisma.invitation.findFirst).mockResolvedValue({
      id: 'inv-1',
      status: 'PENDING',
    } as never)
    const res = makeRes()
    await sendInviteHandler(makeReq({ email: 'x@test.com' }, { id: 'comp-1' }), res)
    expect(res._status).toBe(400)
    expect((res._json as { error: string }).error).toMatch(/sudah terkirim/i)
  })

  it('mengirim email undangan dan mengembalikan 201 pada sukses', async () => {
    const res = makeRes()
    await sendInviteHandler(makeReq({ email: 'baru@test.com' }, { id: 'comp-1' }), res)
    expect(res._status).toBe(201)
    expect(sendInvitationEmail).toHaveBeenCalledOnce()
    expect((res._json as { data: { message: string } }).data.message).toMatch(/berhasil dikirim/i)
  })
})

// ─── POST /api/invite/[token]/accept ─────────────────────────────────────────

describe('POST /api/invite/[token]/accept', () => {
  const VALID_INVITATION = {
    token: 'tok-abc',
    status: 'PENDING',
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // besok
    competitionId: 'comp-1',
    competition: { ...PENDING_COMPETITION },
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getServerSession).mockResolvedValue(USER_SESSION as never)
    vi.mocked(prisma.invitation.findUnique).mockResolvedValue(VALID_INVITATION as never)
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: 'user-1',
      name: 'Peserta',
      teamId: null,
    } as never)
    vi.mocked(prisma.registration.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.$transaction).mockResolvedValue([{}, {}] as never)
  })

  it('menolak method selain POST', async () => {
    const res = makeRes()
    await acceptInviteHandler(makeReq({}, { token: 'tok-abc' }, 'GET'), res)
    expect(res._status).toBe(405)
  })

  it('menolak request tanpa sesi login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const res = makeRes()
    await acceptInviteHandler(makeReq({}, { token: 'tok-abc' }), res)
    expect(res._status).toBe(401)
  })

  it('menolak token yang tidak ditemukan', async () => {
    vi.mocked(prisma.invitation.findUnique).mockResolvedValue(null)
    const res = makeRes()
    await acceptInviteHandler(makeReq({}, { token: 'tok-invalid' }), res)
    expect(res._status).toBe(404)
  })

  it('menolak undangan yang sudah digunakan (status ACCEPTED)', async () => {
    vi.mocked(prisma.invitation.findUnique).mockResolvedValue({
      ...VALID_INVITATION,
      status: 'ACCEPTED',
    } as never)
    const res = makeRes()
    await acceptInviteHandler(makeReq({}, { token: 'tok-abc' }), res)
    expect(res._status).toBe(400)
    expect((res._json as { error: string }).error).toMatch(/sudah digunakan/i)
  })

  it('menolak dan menandai undangan yang kedaluwarsa', async () => {
    vi.mocked(prisma.invitation.findUnique).mockResolvedValue({
      ...VALID_INVITATION,
      expiresAt: new Date(Date.now() - 1000), // kemarin
    } as never)
    const res = makeRes()
    await acceptInviteHandler(makeReq({}, { token: 'tok-abc' }), res)
    expect(res._status).toBe(400)
    expect((res._json as { error: string }).error).toMatch(/kedaluwarsa/i)
    expect(prisma.invitation.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'EXPIRED' } })
    )
  })

  it('menolak jika kompetisi sudah bukan PENDING', async () => {
    vi.mocked(prisma.invitation.findUnique).mockResolvedValue({
      ...VALID_INVITATION,
      competition: { ...PENDING_COMPETITION, status: 'ACTIVE' },
    } as never)
    const res = makeRes()
    await acceptInviteHandler(makeReq({}, { token: 'tok-abc' }), res)
    expect(res._status).toBe(400)
    expect((res._json as { error: string }).error).toMatch(/sudah dimulai/i)
  })

  it('menolak jika user sudah terdaftar', async () => {
    vi.mocked(prisma.registration.findFirst).mockResolvedValue({ id: 'reg-1' } as never)
    const res = makeRes()
    await acceptInviteHandler(makeReq({}, { token: 'tok-abc' }), res)
    expect(res._status).toBe(400)
    expect((res._json as { error: string }).error).toMatch(/sudah terdaftar/i)
  })

  it('menolak user tanpa tim untuk kompetisi bertipe TEAM', async () => {
    vi.mocked(prisma.invitation.findUnique).mockResolvedValue({
      ...VALID_INVITATION,
      competition: { ...PENDING_COMPETITION, type: 'TEAM' },
    } as never)
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: 'user-1',
      name: 'Peserta',
      teamId: null,
    } as never)
    const res = makeRes()
    await acceptInviteHandler(makeReq({}, { token: 'tok-abc' }), res)
    expect(res._status).toBe(400)
    expect((res._json as { error: string }).error).toMatch(/bergabung ke tim/i)
  })

  it('mendaftarkan user dan mengembalikan 200 pada sukses', async () => {
    const res = makeRes()
    await acceptInviteHandler(makeReq({}, { token: 'tok-abc' }), res)
    expect(res._status).toBe(200)
    expect(prisma.$transaction).toHaveBeenCalledOnce()
    const data = (res._json as { data: { message: string; competitionId: string } }).data
    expect(data.message).toMatch(/berhasil mendaftar/i)
    expect(data.competitionId).toBe('comp-1')
  })
})
