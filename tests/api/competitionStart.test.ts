import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest } from 'next'
import type { NextApiResponseServerIO } from '@/pages/api/socket'

// ─── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/notifications', () => ({
  createNotifications: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/prisma', () => ({
  default: {
    competition: { findUnique: vi.fn(), update: vi.fn() },
    match: { createMany: vi.fn() },
    leagueStanding: { createMany: vi.fn(), updateMany: vi.fn() },
    registration: { findMany: vi.fn() },
    $transaction: vi.fn(),
  },
}))

import startHandler from '@/pages/api/competitions/[id]/start'
import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeRes(): NextApiResponseServerIO & { _status: number; _json: unknown } {
  const res = {
    _status: 0,
    _json: undefined as unknown,
    socket: { server: { io: undefined } },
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

function makeReq(query: Record<string, string> = {}, method = 'POST'): NextApiRequest {
  return { method, body: {}, query, headers: {} } as unknown as NextApiRequest
}

const ADMIN_SESSION = {
  user: { id: 'admin-1', role: 'ADMIN', email: 'admin@test.com', name: 'Admin' },
}
const USER_SESSION = { user: { id: 'user-1', role: 'USER', email: 'user@test.com', name: 'User' } }

const BASE_COMPETITION = { id: 'comp-1', name: 'Olimpiade Sains', status: 'PENDING' }

const REGS = [
  { id: 'reg-1', userId: 'u-1', teamId: null, competitionId: 'comp-1' },
  { id: 'reg-2', userId: 'u-2', teamId: null, competitionId: 'comp-1' },
  { id: 'reg-3', userId: 'u-3', teamId: null, competitionId: 'comp-1' },
  { id: 'reg-4', userId: 'u-4', teamId: null, competitionId: 'comp-1' },
]

const REGS_WITH_USER = REGS.map((r) => ({
  ...r,
  user: { id: r.userId! },
  team: null,
}))

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('POST /api/competitions/[id]/start', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getServerSession).mockResolvedValue(ADMIN_SESSION as never)
    vi.mocked(prisma.$transaction).mockResolvedValue([{}, {}, {}] as never)
    vi.mocked(prisma.registration.findMany).mockResolvedValue([] as never)
  })

  it('menolak method selain POST', async () => {
    const res = makeRes()
    await startHandler(makeReq({ id: 'comp-1' }, 'GET'), res)
    expect(res._status).toBe(405)
  })

  it('menolak request tanpa sesi login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const res = makeRes()
    await startHandler(makeReq({ id: 'comp-1' }), res)
    expect(res._status).toBe(401)
  })

  it('menolak user yang bukan admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue(USER_SESSION as never)
    const res = makeRes()
    await startHandler(makeReq({ id: 'comp-1' }), res)
    expect(res._status).toBe(403)
  })

  it('menolak jika kompetisi tidak ditemukan atau bukan PENDING', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue(null)
    const res = makeRes()
    await startHandler(makeReq({ id: 'comp-1' }), res)
    expect(res._status).toBe(400)
  })

  it('menolak kompetisi yang sudah IN_PROGRESS', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue({
      ...BASE_COMPETITION,
      format: 'SINGLE_ELIMINATION',
      status: 'IN_PROGRESS',
      registrations: REGS,
    } as never)
    const res = makeRes()
    await startHandler(makeReq({ id: 'comp-1' }), res)
    expect(res._status).toBe(400)
  })

  describe('SINGLE_ELIMINATION', () => {
    it('menolak jika kurang dari 2 peserta', async () => {
      vi.mocked(prisma.competition.findUnique).mockResolvedValue({
        ...BASE_COMPETITION,
        format: 'SINGLE_ELIMINATION',
        registrations: REGS.slice(0, 1),
      } as never)
      const res = makeRes()
      await startHandler(makeReq({ id: 'comp-1' }), res)
      expect(res._status).toBe(400)
      expect((res._json as { error: string }).error).toMatch(/minimal 2 peserta/)
    })

    it('memulai dengan 4 peserta — membuat 2 match dan mengubah status ke IN_PROGRESS', async () => {
      vi.mocked(prisma.competition.findUnique).mockResolvedValue({
        ...BASE_COMPETITION,
        format: 'SINGLE_ELIMINATION',
        registrations: REGS,
      } as never)
      vi.mocked(prisma.registration.findMany).mockResolvedValue(REGS_WITH_USER as never)

      const res = makeRes()
      await startHandler(makeReq({ id: 'comp-1' }), res)

      expect(res._status).toBe(200)
      expect(prisma.$transaction).toHaveBeenCalledOnce()

      // createMany harus dipanggil dengan 2 match untuk 4 peserta
      expect(prisma.match.createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.arrayContaining([expect.objectContaining({ round: 1 })]),
        })
      )
      const [matchArg] = vi.mocked(prisma.match.createMany).mock.calls[0]
      expect((matchArg as { data: unknown[] }).data).toHaveLength(2)
    })

    it('memulai dengan 3 peserta — peserta ganjil mendapat bye (FINISHED otomatis)', async () => {
      vi.mocked(prisma.competition.findUnique).mockResolvedValue({
        ...BASE_COMPETITION,
        format: 'SINGLE_ELIMINATION',
        registrations: REGS.slice(0, 3),
      } as never)
      vi.mocked(prisma.registration.findMany).mockResolvedValue(REGS_WITH_USER.slice(0, 3) as never)

      const res = makeRes()
      await startHandler(makeReq({ id: 'comp-1' }), res)

      expect(res._status).toBe(200)
      const [matchArg] = vi.mocked(prisma.match.createMany).mock.calls[0]
      const matches = (matchArg as { data: { status?: string; winnerId?: string }[] }).data

      // 2 match: 1 pertandingan normal + 1 bye
      expect(matches).toHaveLength(2)
      const byeMatch = matches.find((m) => m.status === 'FINISHED')
      expect(byeMatch).toBeDefined()
      expect(byeMatch?.winnerId).toBeDefined()
    })

    it('mengirim notifikasi ke semua peserta', async () => {
      const { createNotifications } = await import('@/lib/notifications')
      vi.mocked(prisma.competition.findUnique).mockResolvedValue({
        ...BASE_COMPETITION,
        format: 'SINGLE_ELIMINATION',
        registrations: REGS,
      } as never)
      vi.mocked(prisma.registration.findMany).mockResolvedValue(REGS_WITH_USER as never)

      const res = makeRes()
      await startHandler(makeReq({ id: 'comp-1' }), res)

      expect(createNotifications).toHaveBeenCalledWith(
        expect.arrayContaining(['u-1', 'u-2', 'u-3', 'u-4']),
        'COMPETITION_STARTED',
        expect.stringContaining('Olimpiade Sains'),
        undefined
      )
    })
  })

  describe('ROUND_ROBIN', () => {
    it('menolak jika kurang dari 2 peserta', async () => {
      vi.mocked(prisma.competition.findUnique).mockResolvedValue({
        ...BASE_COMPETITION,
        format: 'ROUND_ROBIN',
        registrations: REGS.slice(0, 1),
      } as never)
      const res = makeRes()
      await startHandler(makeReq({ id: 'comp-1' }), res)
      expect(res._status).toBe(400)
      expect((res._json as { error: string }).error).toMatch(/minimal 2 peserta/)
    })

    it('memulai dengan 3 peserta — membuat 3 match dan 3 standing', async () => {
      vi.mocked(prisma.competition.findUnique).mockResolvedValue({
        ...BASE_COMPETITION,
        format: 'ROUND_ROBIN',
        registrations: REGS.slice(0, 3),
      } as never)
      vi.mocked(prisma.registration.findMany).mockResolvedValue(REGS_WITH_USER.slice(0, 3) as never)

      const res = makeRes()
      await startHandler(makeReq({ id: 'comp-1' }), res)

      expect(res._status).toBe(200)

      // 3 peserta → 3*(3-1)/2 = 3 match
      const [matchArg] = vi.mocked(prisma.match.createMany).mock.calls[0]
      expect((matchArg as { data: unknown[] }).data).toHaveLength(3)

      // 3 standing (satu per peserta)
      const [standingArg] = vi.mocked(prisma.leagueStanding.createMany).mock.calls[0]
      expect((standingArg as { data: unknown[] }).data).toHaveLength(3)
    })

    it('memulai dengan 4 peserta — membuat 6 match dan 4 standing', async () => {
      vi.mocked(prisma.competition.findUnique).mockResolvedValue({
        ...BASE_COMPETITION,
        format: 'ROUND_ROBIN',
        registrations: REGS,
      } as never)
      vi.mocked(prisma.registration.findMany).mockResolvedValue(REGS_WITH_USER as never)

      const res = makeRes()
      await startHandler(makeReq({ id: 'comp-1' }), res)

      expect(res._status).toBe(200)

      // 4 peserta → 4*(4-1)/2 = 6 match
      const [matchArg] = vi.mocked(prisma.match.createMany).mock.calls[0]
      expect((matchArg as { data: unknown[] }).data).toHaveLength(6)

      const [standingArg] = vi.mocked(prisma.leagueStanding.createMany).mock.calls[0]
      expect((standingArg as { data: unknown[] }).data).toHaveLength(4)
    })
  })

  describe('DOUBLE_ELIMINATION', () => {
    it('menolak jika kurang dari 2 peserta', async () => {
      vi.mocked(prisma.competition.findUnique).mockResolvedValue({
        ...BASE_COMPETITION,
        format: 'DOUBLE_ELIMINATION',
        registrations: REGS.slice(0, 1),
      } as never)
      const res = makeRes()
      await startHandler(makeReq({ id: 'comp-1' }), res)
      expect(res._status).toBe(400)
      expect((res._json as { error: string }).error).toMatch(/minimal 2 peserta/)
    })

    it('memulai dengan 4 peserta — membuat 2 match winners bracket ronde 1', async () => {
      vi.mocked(prisma.competition.findUnique).mockResolvedValue({
        ...BASE_COMPETITION,
        format: 'DOUBLE_ELIMINATION',
        registrations: REGS,
      } as never)

      const res = makeRes()
      await startHandler(makeReq({ id: 'comp-1' }), res)

      expect(res._status).toBe(200)
      expect(prisma.$transaction).toHaveBeenCalledOnce()

      const [matchArg] = vi.mocked(prisma.match.createMany).mock.calls[0]
      const matches = (matchArg as { data: { round: number; bracket: string }[] }).data
      expect(matches).toHaveLength(2)
      expect(matches.every((m) => m.round === 1 && m.bracket === 'WINNERS')).toBe(true)
    })

    it('memulai dengan 3 peserta — peserta ganjil mendapat bye (FINISHED otomatis)', async () => {
      vi.mocked(prisma.competition.findUnique).mockResolvedValue({
        ...BASE_COMPETITION,
        format: 'DOUBLE_ELIMINATION',
        registrations: REGS.slice(0, 3),
      } as never)

      const res = makeRes()
      await startHandler(makeReq({ id: 'comp-1' }), res)

      expect(res._status).toBe(200)
      const [matchArg] = vi.mocked(prisma.match.createMany).mock.calls[0]
      const matches = (matchArg as { data: { status?: string; winnerId?: string }[] }).data
      const byeMatch = matches.find((m) => m.status === 'FINISHED')
      expect(byeMatch).toBeDefined()
      expect(byeMatch?.winnerId).toBeDefined()
    })
  })

  describe('SWISS', () => {
    it('menolak jika kurang dari 2 peserta', async () => {
      vi.mocked(prisma.competition.findUnique).mockResolvedValue({
        ...BASE_COMPETITION,
        format: 'SWISS',
        registrations: REGS.slice(0, 1),
      } as never)
      const res = makeRes()
      await startHandler(makeReq({ id: 'comp-1' }), res)
      expect(res._status).toBe(400)
      expect((res._json as { error: string }).error).toMatch(/minimal 2 peserta/)
    })

    it('memulai dengan 4 peserta — membuat 2 match ronde 1 dan 4 standing', async () => {
      vi.mocked(prisma.competition.findUnique).mockResolvedValue({
        ...BASE_COMPETITION,
        format: 'SWISS',
        registrations: REGS,
      } as never)

      const res = makeRes()
      await startHandler(makeReq({ id: 'comp-1' }), res)

      expect(res._status).toBe(200)
      expect(prisma.$transaction).toHaveBeenCalledOnce()

      const [matchArg] = vi.mocked(prisma.match.createMany).mock.calls[0]
      const matches = (matchArg as { data: { round: number }[] }).data
      expect(matches).toHaveLength(2)
      expect(matches.every((m) => m.round === 1)).toBe(true)

      const [standingArg] = vi.mocked(prisma.leagueStanding.createMany).mock.calls[0]
      expect((standingArg as { data: unknown[] }).data).toHaveLength(4)

      // Jumlah peserta genap — tidak ada bye, jadi tidak ada kredit poin manual.
      expect(prisma.leagueStanding.updateMany).not.toHaveBeenCalled()
    })

    it('memulai dengan 3 peserta — peserta ganjil dapat bye & langsung dikredit 3 poin', async () => {
      vi.mocked(prisma.competition.findUnique).mockResolvedValue({
        ...BASE_COMPETITION,
        format: 'SWISS',
        registrations: REGS.slice(0, 3),
      } as never)

      const res = makeRes()
      await startHandler(makeReq({ id: 'comp-1' }), res)

      expect(res._status).toBe(200)
      const [matchArg] = vi.mocked(prisma.match.createMany).mock.calls[0]
      const matches = (matchArg as { data: { status?: string; winnerId?: string }[] }).data
      const byeMatch = matches.find((m) => m.status === 'FINISHED')
      expect(byeMatch).toBeDefined()
      expect(byeMatch?.winnerId).toBeDefined()

      expect(prisma.leagueStanding.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { competitionId: 'comp-1', registrationId: byeMatch?.winnerId },
          data: expect.objectContaining({
            wins: { increment: 1 },
            points: { increment: 3 },
            played: { increment: 1 },
          }),
        })
      )
    })
  })

  it('menolak format HYBRID yang belum didukung', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue({
      ...BASE_COMPETITION,
      format: 'HYBRID',
      registrations: REGS,
    } as never)
    const res = makeRes()
    await startHandler(makeReq({ id: 'comp-1' }), res)
    expect(res._status).toBe(400)
    expect((res._json as { error: string }).error).toMatch(/belum didukung/)
  })
})
