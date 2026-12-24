import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest } from 'next'
import type { NextApiResponseServerIO } from '@/pages/api/socket'

// ─── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/notifications', () => ({
  createNotifications: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/lib/activity', () => ({ recordActivity: vi.fn().mockResolvedValue(undefined) }))

vi.mock('@/lib/prisma', () => ({
  default: {
    match: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    leagueStanding: { updateMany: vi.fn() },
    competition: { findUnique: vi.fn(), update: vi.fn() },
    registration: { findUnique: vi.fn() },
  },
}))

import matchHandler from '@/pages/api/competitions/[id]/matches/[matchId]'
import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import { createNotifications } from '@/lib/notifications'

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

function makeReq(
  body: unknown,
  query: Record<string, string> = {},
  method = 'PUT'
): NextApiRequest {
  return { method, body, query, headers: {} } as unknown as NextApiRequest
}

const ADMIN_SESSION = { user: { id: 'admin-1', role: 'ADMIN' } }
const USER_SESSION = { user: { id: 'user-1', role: 'USER' } }

// Match dasar untuk round robin (in progress)
const RR_MATCH_BASE = {
  id: 'match-1',
  round: 1,
  status: 'IN_PROGRESS',
  score1: null,
  score2: null,
  winnerId: null,
  participant1Id: 'reg-1',
  participant2Id: 'reg-2',
  scheduledAt: null,
  competition: { id: 'comp-1', name: 'Liga Sains', format: 'ROUND_ROBIN' },
}

// Match dasar untuk single elimination
const SE_MATCH_BASE = {
  ...RR_MATCH_BASE,
  competition: { id: 'comp-1', name: 'Piala Sains', format: 'SINGLE_ELIMINATION' },
}

// Match dasar untuk double elimination (winners bracket ronde 1)
const DE_MATCH_BASE = {
  ...RR_MATCH_BASE,
  bracket: 'WINNERS',
  competition: { id: 'comp-1', name: 'Piala Sains', format: 'DOUBLE_ELIMINATION' },
}

// Match dasar untuk Swiss (ronde 1)
const SWISS_MATCH_BASE = {
  ...RR_MATCH_BASE,
  competition: { id: 'comp-1', name: 'Turnamen Swiss', format: 'SWISS' },
}

// Participant mock
const P1_REG = { id: 'reg-1', user: { id: 'u-1', name: 'Budi' }, team: null }
const P2_REG = { id: 'reg-2', user: { id: 'u-2', name: 'Ani' }, team: null }

// Updated match yang dikembalikan oleh prisma.match.update
function makeUpdatedMatch(winnerId: string | null) {
  return {
    ...RR_MATCH_BASE,
    status: 'FINISHED',
    score1: 3,
    score2: 1,
    winnerId,
    participant1: { ...P1_REG },
    participant2: { ...P2_REG },
    winner: winnerId === 'reg-1' ? { ...P1_REG } : winnerId === 'reg-2' ? { ...P2_REG } : null,
  }
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('PUT /api/competitions/[id]/matches/[matchId]', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getServerSession).mockResolvedValue(ADMIN_SESSION as never)
    vi.mocked(prisma.match.count).mockResolvedValue(1 as never) // masih ada match tersisa
    vi.mocked(prisma.registration.findUnique)
      .mockResolvedValueOnce(P1_REG as never)
      .mockResolvedValueOnce(P2_REG as never)
  })

  it('menolak method selain PUT', async () => {
    const res = makeRes()
    await matchHandler(makeReq({}, { id: 'comp-1', matchId: 'match-1' }, 'POST'), res)
    expect(res._status).toBe(405)
  })

  it('menolak request tanpa sesi login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const res = makeRes()
    await matchHandler(makeReq({}, { id: 'comp-1', matchId: 'match-1' }), res)
    expect(res._status).toBe(401)
  })

  it('menolak user yang bukan admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue(USER_SESSION as never)
    const res = makeRes()
    await matchHandler(makeReq({}, { id: 'comp-1', matchId: 'match-1' }), res)
    expect(res._status).toBe(403)
  })

  it('menolak jika match tidak ditemukan', async () => {
    vi.mocked(prisma.match.findFirst).mockResolvedValue(null)
    const res = makeRes()
    await matchHandler(makeReq({ status: 'FINISHED' }, { id: 'comp-1', matchId: 'match-1' }), res)
    expect(res._status).toBe(404)
  })

  it('menolak edit match yang sudah FINISHED tanpa force', async () => {
    vi.mocked(prisma.match.findFirst).mockResolvedValue({
      ...RR_MATCH_BASE,
      status: 'FINISHED',
      winnerId: 'reg-1',
    } as never)
    const res = makeRes()
    await matchHandler(
      makeReq(
        { status: 'FINISHED', score1: 2, score2: 0, winnerId: 'reg-1' },
        { id: 'comp-1', matchId: 'match-1' }
      ),
      res
    )
    expect(res._status).toBe(400)
    expect((res._json as { error: string }).error).toMatch(/force override/)
  })

  describe('Penjadwalan match (scheduledAt only)', () => {
    it('menyimpan jadwal dan mengirim notifikasi', async () => {
      vi.mocked(prisma.match.findFirst).mockResolvedValue(RR_MATCH_BASE as never)
      const scheduledMatch = { ...RR_MATCH_BASE, scheduledAt: new Date('2026-06-20T10:00:00Z') }
      vi.mocked(prisma.match.update).mockResolvedValue(scheduledMatch as never)
      vi.mocked(prisma.match.findUnique).mockResolvedValue({
        ...scheduledMatch,
        participant1: { ...P1_REG },
        participant2: { ...P2_REG },
        competition: RR_MATCH_BASE.competition,
      } as never)

      const res = makeRes()
      await matchHandler(
        makeReq({ scheduledAt: '2026-06-20T10:00:00Z' }, { id: 'comp-1', matchId: 'match-1' }),
        res
      )

      expect(res._status).toBe(200)
      expect(prisma.match.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ scheduledAt: expect.any(Date) }),
        })
      )
      expect(createNotifications).toHaveBeenCalledWith(
        expect.arrayContaining(['u-1', 'u-2']),
        'MATCH_SCHEDULED',
        expect.stringContaining('Budi vs Ani'),
        undefined
      )
    })
  })

  describe('SINGLE_ELIMINATION', () => {
    it('menolak finish tanpa winnerId', async () => {
      vi.mocked(prisma.match.findFirst).mockResolvedValue(SE_MATCH_BASE as never)
      const res = makeRes()
      await matchHandler(
        makeReq({ status: 'FINISHED', score1: 3, score2: 1 }, { id: 'comp-1', matchId: 'match-1' }),
        res
      )
      expect(res._status).toBe(400)
      expect((res._json as { error: string }).error).toMatch(/membutuhkan pemenang/)
    })

    it('menyelesaikan match dengan pemenang dan meneruskan bracket', async () => {
      vi.mocked(prisma.match.findFirst).mockResolvedValue(SE_MATCH_BASE as never)
      vi.mocked(prisma.match.update).mockResolvedValue(makeUpdatedMatch('reg-1') as never)

      // advanceSingleEliminationBracket: semua match selesai → winners count = 1 → kompetisi FINISHED
      const { match: matchPrisma } = { match: prisma.match }
      vi.mocked(matchPrisma.count).mockResolvedValue(1 as never) // masih ada match di round lain
      // Gunakan mock untuk findMany yang digunakan oleh advanceSingleEliminationBracket
      ;(prisma.match as unknown as { findMany: ReturnType<typeof vi.fn> }).findMany = vi
        .fn()
        .mockResolvedValue([
          { id: 'match-1', status: 'FINISHED', winnerId: 'reg-1', round: 1 },
        ] as never)
      ;(prisma.match as unknown as { createMany: ReturnType<typeof vi.fn> }).createMany = vi
        .fn()
        .mockResolvedValue({} as never)

      const res = makeRes()
      await matchHandler(
        makeReq(
          { status: 'FINISHED', score1: 3, score2: 1, winnerId: 'reg-1' },
          { id: 'comp-1', matchId: 'match-1' }
        ),
        res
      )

      expect(res._status).toBe(200)
      expect(prisma.match.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'FINISHED', winnerId: 'reg-1' }),
        })
      )
    })
  })

  describe('DOUBLE_ELIMINATION', () => {
    it('menolak finish tanpa winnerId', async () => {
      vi.mocked(prisma.match.findFirst).mockResolvedValue(DE_MATCH_BASE as never)
      const res = makeRes()
      await matchHandler(
        makeReq({ status: 'FINISHED', score1: 3, score2: 1 }, { id: 'comp-1', matchId: 'match-1' }),
        res
      )
      expect(res._status).toBe(400)
      expect((res._json as { error: string }).error).toMatch(/membutuhkan pemenang/)
    })

    it('menyelesaikan match dan meregenerasi bracket losers/grand final via lib/doubleElimination', async () => {
      vi.mocked(prisma.match.findFirst).mockResolvedValue(DE_MATCH_BASE as never)
      vi.mocked(prisma.match.update).mockResolvedValue(makeUpdatedMatch('reg-1') as never)

      // Simulasikan state bracket setelah match ini selesai: 1 match winners bracket lain
      // (belum selesai) — advanceDoubleElimination hanya akan melihat match yang sudah ada.
      const findManyMock = vi.fn().mockResolvedValue([
        {
          round: 1,
          bracket: 'WINNERS',
          participant1Id: 'reg-1',
          participant2Id: 'reg-2',
          winnerId: 'reg-1',
          status: 'FINISHED',
        },
        {
          round: 1,
          bracket: 'WINNERS',
          participant1Id: 'reg-3',
          participant2Id: 'reg-4',
          winnerId: null,
          status: 'PENDING',
        },
      ] as never)
      const createManyMock = vi.fn().mockResolvedValue({} as never)
      ;(prisma.match as unknown as { findMany: typeof findManyMock }).findMany = findManyMock
      ;(prisma.match as unknown as { createMany: typeof createManyMock }).createMany =
        createManyMock

      const res = makeRes()
      await matchHandler(
        makeReq(
          { status: 'FINISHED', score1: 3, score2: 1, winnerId: 'reg-1' },
          { id: 'comp-1', matchId: 'match-1' }
        ),
        res
      )

      expect(res._status).toBe(200)
      expect(findManyMock).toHaveBeenCalledWith(
        expect.objectContaining({ where: { competitionId: 'comp-1' } })
      )
      // Winners bracket ronde 1 belum semua selesai (match reg-3 vs reg-4 masih pending) —
      // belum ada match baru yang perlu dibuat.
      expect(createManyMock).not.toHaveBeenCalled()
    })

    it('meregenerasi winners bracket ronde 2 saat semua match ronde 1 selesai', async () => {
      vi.mocked(prisma.match.findFirst).mockResolvedValue(DE_MATCH_BASE as never)
      vi.mocked(prisma.match.update).mockResolvedValue(makeUpdatedMatch('reg-1') as never)

      const findManyMock = vi.fn().mockResolvedValue([
        {
          round: 1,
          bracket: 'WINNERS',
          participant1Id: 'reg-1',
          participant2Id: 'reg-2',
          winnerId: 'reg-1',
          status: 'FINISHED',
        },
        {
          round: 1,
          bracket: 'WINNERS',
          participant1Id: 'reg-3',
          participant2Id: 'reg-4',
          winnerId: 'reg-3',
          status: 'FINISHED',
        },
      ] as never)
      const createManyMock = vi.fn().mockResolvedValue({} as never)
      ;(prisma.match as unknown as { findMany: typeof findManyMock }).findMany = findManyMock
      ;(prisma.match as unknown as { createMany: typeof createManyMock }).createMany =
        createManyMock

      const res = makeRes()
      await matchHandler(
        makeReq(
          { status: 'FINISHED', score1: 3, score2: 1, winnerId: 'reg-1' },
          { id: 'comp-1', matchId: 'match-1' }
        ),
        res
      )

      expect(res._status).toBe(200)
      expect(createManyMock).toHaveBeenCalledTimes(1)
      const created = createManyMock.mock.calls[0][0].data as Array<{
        round: number
        bracket: string
      }>
      // Winners bracket ronde 2 (reg-1 vs reg-3) DAN losers bracket ronde 1 (reg-2 vs reg-4)
      // harus dibuat sekaligus.
      expect(created).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ round: 2, bracket: 'WINNERS', competitionId: 'comp-1' }),
          expect.objectContaining({ round: 1, bracket: 'LOSERS', competitionId: 'comp-1' }),
        ])
      )
    })
  })

  describe('SWISS', () => {
    beforeEach(() => {
      ;(prisma.match as unknown as { findMany: ReturnType<typeof vi.fn> }).findMany = vi
        .fn()
        .mockResolvedValue([])
      ;(prisma.match as unknown as { createMany: ReturnType<typeof vi.fn> }).createMany = vi
        .fn()
        .mockResolvedValue({} as never)
    })

    it('membolehkan finish tanpa winnerId (seri)', async () => {
      vi.mocked(prisma.match.findFirst).mockResolvedValue(SWISS_MATCH_BASE as never)
      vi.mocked(prisma.match.update).mockResolvedValue(makeUpdatedMatch(null) as never)
      vi.mocked(prisma.leagueStanding.updateMany).mockResolvedValue({ count: 1 } as never)

      const res = makeRes()
      await matchHandler(
        makeReq({ status: 'FINISHED', score1: 1, score2: 1 }, { id: 'comp-1', matchId: 'match-1' }),
        res
      )

      expect(res._status).toBe(200)
      // Seri: masing-masing peserta +1 poin (bukan menang/kalah)
      expect(prisma.leagueStanding.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { competitionId: 'comp-1', registrationId: 'reg-1' },
          data: expect.objectContaining({ draws: { increment: 1 }, points: { increment: 1 } }),
        })
      )
    })

    it('belum meregenerasi ronde 2 kalau ronde 1 belum semua selesai', async () => {
      vi.mocked(prisma.match.findFirst).mockResolvedValue(SWISS_MATCH_BASE as never)
      vi.mocked(prisma.match.update).mockResolvedValue(makeUpdatedMatch('reg-1') as never)
      vi.mocked(prisma.leagueStanding.updateMany).mockResolvedValue({ count: 1 } as never)

      const findManyMock = vi.fn().mockResolvedValue([
        {
          round: 1,
          participant1Id: 'reg-1',
          participant2Id: 'reg-2',
          winnerId: 'reg-1',
          status: 'FINISHED',
        },
        {
          round: 1,
          participant1Id: 'reg-3',
          participant2Id: 'reg-4',
          winnerId: null,
          status: 'PENDING',
        },
      ] as never)
      const createManyMock = vi.fn().mockResolvedValue({} as never)
      ;(prisma.match as unknown as { findMany: typeof findManyMock }).findMany = findManyMock
      ;(prisma.match as unknown as { createMany: typeof createManyMock }).createMany =
        createManyMock

      const res = makeRes()
      await matchHandler(
        makeReq(
          { status: 'FINISHED', score1: 3, score2: 1, winnerId: 'reg-1' },
          { id: 'comp-1', matchId: 'match-1' }
        ),
        res
      )

      expect(res._status).toBe(200)
      expect(createManyMock).not.toHaveBeenCalled()
    })

    it('meregenerasi ronde 2 saat ronde 1 tuntas (4 peserta)', async () => {
      vi.mocked(prisma.match.findFirst).mockResolvedValue(SWISS_MATCH_BASE as never)
      vi.mocked(prisma.match.update).mockResolvedValue(makeUpdatedMatch('reg-1') as never)
      vi.mocked(prisma.leagueStanding.updateMany).mockResolvedValue({ count: 1 } as never)

      const findManyMock = vi.fn().mockResolvedValue([
        {
          round: 1,
          participant1Id: 'reg-1',
          participant2Id: 'reg-2',
          winnerId: 'reg-1',
          status: 'FINISHED',
        },
        {
          round: 1,
          participant1Id: 'reg-3',
          participant2Id: 'reg-4',
          winnerId: 'reg-3',
          status: 'FINISHED',
        },
      ] as never)
      const createManyMock = vi.fn().mockResolvedValue({} as never)
      ;(prisma.match as unknown as { findMany: typeof findManyMock }).findMany = findManyMock
      ;(prisma.match as unknown as { createMany: typeof createManyMock }).createMany =
        createManyMock

      const res = makeRes()
      await matchHandler(
        makeReq(
          { status: 'FINISHED', score1: 3, score2: 1, winnerId: 'reg-1' },
          { id: 'comp-1', matchId: 'match-1' }
        ),
        res
      )

      expect(res._status).toBe(200)
      expect(createManyMock).toHaveBeenCalledTimes(1)
      const created = createManyMock.mock.calls[0][0].data as Array<{ round: number }>
      expect(created.every((m) => m.round === 2)).toBe(true)
      expect(created).toHaveLength(2) // reg-1 vs reg-3 (menang), reg-2 vs reg-4 (kalah)
      expect(vi.mocked(prisma.competition.update)).not.toHaveBeenCalled()
    })

    it('menyelesaikan kompetisi saat ronde terakhir tuntas (4 peserta, 2 ronde)', async () => {
      vi.mocked(prisma.match.findFirst).mockResolvedValue(SWISS_MATCH_BASE as never)
      vi.mocked(prisma.match.update).mockResolvedValue(makeUpdatedMatch('reg-1') as never)
      vi.mocked(prisma.leagueStanding.updateMany).mockResolvedValue({ count: 1 } as never)

      const findManyMock = vi.fn().mockResolvedValue([
        {
          round: 1,
          participant1Id: 'reg-1',
          participant2Id: 'reg-2',
          winnerId: 'reg-1',
          status: 'FINISHED',
        },
        {
          round: 1,
          participant1Id: 'reg-3',
          participant2Id: 'reg-4',
          winnerId: 'reg-3',
          status: 'FINISHED',
        },
        {
          round: 2,
          participant1Id: 'reg-1',
          participant2Id: 'reg-3',
          winnerId: 'reg-1',
          status: 'FINISHED',
        },
        {
          round: 2,
          participant1Id: 'reg-2',
          participant2Id: 'reg-4',
          winnerId: 'reg-4',
          status: 'FINISHED',
        },
      ] as never)
      const createManyMock = vi.fn().mockResolvedValue({} as never)
      ;(prisma.match as unknown as { findMany: typeof findManyMock }).findMany = findManyMock
      ;(prisma.match as unknown as { createMany: typeof createManyMock }).createMany =
        createManyMock

      const res = makeRes()
      await matchHandler(
        makeReq(
          { status: 'FINISHED', score1: 3, score2: 1, winnerId: 'reg-1' },
          { id: 'comp-1', matchId: 'match-1' }
        ),
        res
      )

      expect(res._status).toBe(200)
      expect(createManyMock).not.toHaveBeenCalled()
      expect(prisma.competition.update).toHaveBeenCalledWith({
        where: { id: 'comp-1' },
        data: { status: 'FINISHED' },
      })
    })
  })

  describe('ROUND_ROBIN — update standing', () => {
    it('menambah poin pemenang dan losses ke yang kalah', async () => {
      vi.mocked(prisma.match.findFirst).mockResolvedValue(RR_MATCH_BASE as never)
      vi.mocked(prisma.match.update).mockResolvedValue(makeUpdatedMatch('reg-1') as never)
      vi.mocked(prisma.leagueStanding.updateMany).mockResolvedValue({ count: 1 } as never)

      const res = makeRes()
      await matchHandler(
        makeReq(
          { status: 'FINISHED', score1: 3, score2: 1, winnerId: 'reg-1' },
          { id: 'comp-1', matchId: 'match-1' }
        ),
        res
      )

      expect(res._status).toBe(200)
      // updateMany dipanggil dua kali: satu untuk pemenang, satu untuk yang kalah
      expect(prisma.leagueStanding.updateMany).toHaveBeenCalledTimes(2)

      const calls = vi.mocked(prisma.leagueStanding.updateMany).mock.calls
      const winnerCall = calls.find(
        (c) => (c[0] as { data: { wins?: unknown } }).data.wins !== undefined
      )
      const loserCall = calls.find(
        (c) => (c[0] as { data: { losses?: unknown } }).data.losses !== undefined
      )

      expect(winnerCall?.[0]).toMatchObject({
        where: expect.objectContaining({ registrationId: 'reg-1' }),
        data: { wins: { increment: 1 }, points: { increment: 3 }, played: { increment: 1 } },
      })
      expect(loserCall?.[0]).toMatchObject({
        where: expect.objectContaining({ registrationId: 'reg-2' }),
        data: { losses: { increment: 1 }, played: { increment: 1 } },
      })
    })

    it('menambah poin seri ke kedua peserta jika winnerId null', async () => {
      vi.mocked(prisma.match.findFirst).mockResolvedValue(RR_MATCH_BASE as never)
      vi.mocked(prisma.match.update).mockResolvedValue(makeUpdatedMatch(null) as never)
      vi.mocked(prisma.leagueStanding.updateMany).mockResolvedValue({ count: 1 } as never)

      const res = makeRes()
      await matchHandler(
        makeReq(
          { status: 'FINISHED', score1: 2, score2: 2, winnerId: null },
          { id: 'comp-1', matchId: 'match-1' }
        ),
        res
      )

      expect(res._status).toBe(200)
      const calls = vi.mocked(prisma.leagueStanding.updateMany).mock.calls
      expect(calls).toHaveLength(2)
      calls.forEach((call) => {
        expect((call[0] as { data: { draws?: unknown } }).data).toMatchObject({
          draws: { increment: 1 },
          points: { increment: 1 },
          played: { increment: 1 },
        })
      })
    })

    it('auto-finish kompetisi jika semua match sudah selesai', async () => {
      vi.mocked(prisma.match.findFirst).mockResolvedValue(RR_MATCH_BASE as never)
      vi.mocked(prisma.match.update).mockResolvedValue(makeUpdatedMatch('reg-1') as never)
      vi.mocked(prisma.leagueStanding.updateMany).mockResolvedValue({ count: 1 } as never)
      vi.mocked(prisma.match.count).mockResolvedValue(0 as never) // tidak ada match tersisa

      const res = makeRes()
      await matchHandler(
        makeReq(
          { status: 'FINISHED', score1: 3, score2: 1, winnerId: 'reg-1' },
          { id: 'comp-1', matchId: 'match-1' }
        ),
        res
      )

      expect(prisma.competition.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'comp-1' }, data: { status: 'FINISHED' } })
      )
    })
  })

  describe('Force override (koreksi hasil)', () => {
    const FINISHED_RR_MATCH = {
      ...RR_MATCH_BASE,
      status: 'FINISHED',
      score1: 3,
      score2: 1,
      winnerId: 'reg-1', // pemenang lama
    }

    it('membalik standing lama sebelum menerapkan standing baru', async () => {
      vi.mocked(prisma.match.findFirst).mockResolvedValue(FINISHED_RR_MATCH as never)
      vi.mocked(prisma.match.update).mockResolvedValue(makeUpdatedMatch('reg-2') as never)
      vi.mocked(prisma.leagueStanding.updateMany).mockResolvedValue({ count: 1 } as never)

      const res = makeRes()
      await matchHandler(
        makeReq(
          { status: 'FINISHED', score1: 1, score2: 3, winnerId: 'reg-2', force: true },
          { id: 'comp-1', matchId: 'match-1' }
        ),
        res
      )

      expect(res._status).toBe(200)

      // updateMany dipanggil 4x: 2x reverse (lama) + 2x apply (baru)
      expect(prisma.leagueStanding.updateMany).toHaveBeenCalledTimes(4)

      const calls = vi.mocked(prisma.leagueStanding.updateMany).mock.calls

      // Reverse: reg-1 (lama menang → decrement wins/points) & reg-2 (lama kalah → decrement losses)
      const decrementWinCall = calls.find(
        (c) =>
          (c[0] as { data: { wins?: { decrement?: number } } }).data.wins?.decrement !== undefined
      )
      expect(decrementWinCall?.[0]).toMatchObject({
        where: expect.objectContaining({ registrationId: 'reg-1' }),
        data: { wins: { decrement: 1 }, points: { decrement: 3 }, played: { decrement: 1 } },
      })

      // Apply baru: reg-2 menang → increment wins/points
      const incrementWinCall = calls.find(
        (c) =>
          (c[0] as { data: { wins?: { increment?: number } } }).data.wins?.increment !== undefined
      )
      expect(incrementWinCall?.[0]).toMatchObject({
        where: expect.objectContaining({ registrationId: 'reg-2' }),
        data: { wins: { increment: 1 }, points: { increment: 3 }, played: { increment: 1 } },
      })
    })

    it('mengirim notifikasi dengan prefix [Koreksi]', async () => {
      vi.mocked(prisma.match.findFirst).mockResolvedValue(FINISHED_RR_MATCH as never)
      vi.mocked(prisma.match.update).mockResolvedValue(makeUpdatedMatch('reg-2') as never)
      vi.mocked(prisma.leagueStanding.updateMany).mockResolvedValue({ count: 1 } as never)

      const res = makeRes()
      await matchHandler(
        makeReq(
          { status: 'FINISHED', score1: 1, score2: 3, winnerId: 'reg-2', force: true },
          { id: 'comp-1', matchId: 'match-1' }
        ),
        res
      )

      expect(createNotifications).toHaveBeenCalledWith(
        expect.any(Array),
        'MATCH_FINISHED',
        expect.stringContaining('[Koreksi]'),
        undefined
      )
    })
  })

  describe('Notifikasi', () => {
    it('mengirim notifikasi MATCH_FINISHED ke kedua peserta saat match selesai', async () => {
      vi.mocked(prisma.match.findFirst).mockResolvedValue(RR_MATCH_BASE as never)
      vi.mocked(prisma.match.update).mockResolvedValue(makeUpdatedMatch('reg-1') as never)
      vi.mocked(prisma.leagueStanding.updateMany).mockResolvedValue({ count: 1 } as never)

      const res = makeRes()
      await matchHandler(
        makeReq(
          { status: 'FINISHED', score1: 3, score2: 1, winnerId: 'reg-1' },
          { id: 'comp-1', matchId: 'match-1' }
        ),
        res
      )

      expect(createNotifications).toHaveBeenCalledWith(
        expect.arrayContaining(['u-1', 'u-2']),
        'MATCH_FINISHED',
        expect.stringContaining('Budi vs Ani'),
        undefined
      )
    })
  })
})
