import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiHandler } from 'next'

vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/cloudinary', () => ({ default: { uploader: { upload: vi.fn() } } }))
vi.mock('@/lib/email', () => ({ sendInvitationEmail: vi.fn() }))
vi.mock('@/lib/notifications', () => ({ createNotifications: vi.fn() }))
vi.mock('@/lib/activity', () => ({ recordActivity: vi.fn() }))
vi.mock('@/lib/prisma', () => {
  const client = {
    team: { findUnique: vi.fn(), findFirst: vi.fn() },
    quiz: { findFirst: vi.fn() },
    subscription: { findUnique: vi.fn() },
    competition: { findUnique: vi.fn(), create: vi.fn(), count: vi.fn(), update: vi.fn() },
    match: { findFirst: vi.fn(), update: vi.fn() },
    registration: { findFirst: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  }
  client.$transaction.mockImplementation((fn: (tx: typeof client) => unknown) => fn(client))
  return { default: client }
})

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import createHandler from '@/pages/api/competitions/create'
import startHandler from '@/pages/api/competitions/[id]/start'
import finishHandler from '@/pages/api/competitions/[id]/finish'
import editHandler from '@/pages/api/competitions/[id]/edit'
import deleteHandler from '@/pages/api/competitions/[id]/delete'
import posterHandler from '@/pages/api/competitions/[id]/poster'
import inviteHandler from '@/pages/api/competitions/[id]/invite'
import sponsorHandler from '@/pages/api/competitions/[id]/sponsor'
import exportHandler from '@/pages/api/competitions/[id]/export'
import matchHandler from '@/pages/api/competitions/[id]/matches/[matchId]'
import { ADMIN, LEADER, OUTSIDER, makeReq, makeRes } from '../helpers/apiMock'

const BODY = { name: 'Lomba Kelas', type: 'INDIVIDUAL', format: 'ROUND_ROBIN' }
const nextYear = new Date(Date.now() + 365 * 86_400_000)

const create = async (body: object = BODY) => {
  const res = makeRes()
  await createHandler(makeReq('POST', { body }), res)
  return res
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getServerSession).mockResolvedValue(LEADER)
  vi.mocked(prisma.team.findUnique).mockResolvedValue({ id: 'team-1' } as never)
  vi.mocked(prisma.subscription.findUnique).mockResolvedValue(null)
  vi.mocked(prisma.competition.count).mockResolvedValue(0)
  vi.mocked(prisma.competition.create).mockResolvedValue({ id: 'c-new' } as never)
})

describe('POST /api/competitions/create — kuota tim', () => {
  it('tim gratis dengan 2 kompetisi masih bisa membuat, dan kompetisi tercatat miliknya', async () => {
    vi.mocked(prisma.competition.count).mockResolvedValue(2)
    const res = await create()
    expect(res._status).toBe(201)
    expect(prisma.competition.create).toHaveBeenCalledWith({
      data: { ...BODY, organizerTeamId: 'team-1' },
    })
  })

  it('tim gratis yang sudah 3 kompetisi ditolak dengan pesan jelas', async () => {
    vi.mocked(prisma.competition.count).mockResolvedValue(3)
    const res = await create()
    expect(res._status).toBe(403)
    expect(res._json.error).toMatch(/3 kompetisi bulan ini.*Organizer/)
    expect(prisma.competition.create).not.toHaveBeenCalled()
  })

  it('langganan Organizer aktif tidak dibatasi', async () => {
    vi.mocked(prisma.competition.count).mockResolvedValue(50)
    vi.mocked(prisma.subscription.findUnique).mockResolvedValue({
      plan: 'ORGANIZER',
      status: 'ACTIVE',
      periodEnd: nextYear,
    } as never)
    expect((await create())._status).toBe(201)
  })

  it('langganan yang sudah lewat jatuh tempo kembali kena batas', async () => {
    vi.mocked(prisma.competition.count).mockResolvedValue(3)
    vi.mocked(prisma.subscription.findUnique).mockResolvedValue({
      plan: 'ORGANIZER',
      status: 'ACTIVE',
      periodEnd: new Date(Date.now() - 1000),
    } as never)
    expect((await create())._status).toBe(403)
  })

  it('mengunci baris tim sebelum menghitung supaya request bersamaan tidak lolos', async () => {
    await create()
    const lock = vi.mocked(prisma.$queryRaw).mock.invocationCallOrder[0]
    const count = vi.mocked(prisma.competition.count).mock.invocationCallOrder[0]
    expect(lock).toBeLessThan(count)
  })

  it('kuota menghitung semua status dalam bulan berjalan', async () => {
    await create()
    const where = vi.mocked(prisma.competition.count).mock.calls[0][0]?.where
    expect(where).toEqual({
      organizerTeamId: 'team-1',
      createdAt: { gte: expect.any(Date), lt: expect.any(Date) },
    })
  })

  it('field pemilik, status, dan sponsor dari body diabaikan', async () => {
    await create({ ...BODY, organizerTeamId: 'team-lain', status: 'FINISHED', sponsorName: 'X' })
    expect(prisma.competition.create).toHaveBeenCalledWith({
      data: { ...BODY, organizerTeamId: 'team-1' },
    })
  })

  it('bukan ketua tim ditolak', async () => {
    vi.mocked(prisma.team.findUnique).mockResolvedValue(null)
    expect((await create())._status).toBe(403)
    expect(prisma.competition.create).not.toHaveBeenCalled()
  })

  it('ketua tim tidak bisa memakai paket kuis yang tidak publik', async () => {
    vi.mocked(prisma.quiz.findFirst).mockResolvedValue(null)
    const res = await create({ ...BODY, type: 'QUIZ', quizId: 'quiz-privat' })
    expect(res._status).toBe(400)
    expect(prisma.competition.create).not.toHaveBeenCalled()
  })

  it('admin membuat kompetisi platform tanpa kuota maupun pemilik', async () => {
    vi.mocked(getServerSession).mockResolvedValue(ADMIN)
    vi.mocked(prisma.competition.count).mockResolvedValue(99)
    expect((await create())._status).toBe(201)
    expect(prisma.competition.create).toHaveBeenCalledWith({ data: BODY })
  })

  it('admin yang juga ketua tim tetap kena kuota saat membuat atas nama tim', async () => {
    vi.mocked(getServerSession).mockResolvedValue(ADMIN)
    vi.mocked(prisma.competition.count).mockResolvedValue(3)
    expect((await create({ ...BODY, asTeam: true }))._status).toBe(403)
  })
})

describe('Izin mengelola kompetisi', () => {
  const endpoints: [string, NextApiHandler, string][] = [
    ['start', startHandler as NextApiHandler, 'POST'],
    ['finish', finishHandler, 'POST'],
    ['edit', editHandler, 'PATCH'],
    ['delete', deleteHandler, 'DELETE'],
    ['poster', posterHandler, 'POST'],
    ['invite', inviteHandler, 'POST'],
    ['sponsor', sponsorHandler, 'PUT'],
    ['sponsor (hapus)', sponsorHandler, 'DELETE'],
    ['export', exportHandler, 'GET'],
    ['hasil match', matchHandler as NextApiHandler, 'PUT'],
  ]
  const run = async (handler: NextApiHandler, method: string) => {
    const res = makeRes()
    await handler(makeReq(method, { query: { id: 'c1', matchId: 'm1' } }), res)
    return res._status
  }

  it.each(endpoints)('%s: ketua tim lain ditolak (403)', async (_name, handler, method) => {
    vi.mocked(getServerSession).mockResolvedValue(OUTSIDER)
    vi.mocked(prisma.team.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.competition.findUnique).mockResolvedValue({
      organizerTeam: { leaderId: 'leader-1' },
    } as never)
    expect(await run(handler, method)).toBe(403)
  })

  it.each(endpoints)(
    '%s: user biasa ditolak di kompetisi platform',
    async (_name, handler, method) => {
      vi.mocked(getServerSession).mockResolvedValue(OUTSIDER)
      vi.mocked(prisma.team.findFirst).mockResolvedValue(null)
      vi.mocked(prisma.competition.findUnique).mockResolvedValue({ organizerTeam: null } as never)
      expect(await run(handler, method)).toBe(403)
    }
  )

  it.each(endpoints)('%s: tanpa login 401', async (_name, handler, method) => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    expect(await run(handler, method)).toBe(401)
  })

  it('ketua tim penyelenggara bisa menyelesaikan kompetisinya', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue({
      id: 'c1',
      status: 'IN_PROGRESS',
      organizerTeam: { leaderId: 'leader-1' },
    } as never)
    expect(await run(finishHandler, 'POST')).toBe(200)
  })

  it('edit: ketua tim tidak bisa mengganti ke paket kuis privat', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue({
      id: 'c1',
      status: 'PENDING',
      quizId: 'lama',
      organizerTeam: { leaderId: 'leader-1' },
    } as never)
    vi.mocked(prisma.quiz.findFirst).mockResolvedValue(null)
    const res = makeRes()
    await editHandler(makeReq('PATCH', { query: { id: 'c1' }, body: { quizId: 'privat' } }), res)
    expect(res._status).toBe(400)
    expect(prisma.competition.update).not.toHaveBeenCalled()
  })

  it('hasil match: pemenang harus peserta match itu', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue({
      organizerTeam: { leaderId: 'leader-1' },
    } as never)
    vi.mocked(prisma.match.findFirst).mockResolvedValue({
      id: 'm1',
      status: 'IN_PROGRESS',
      participant1Id: 'r1',
      participant2Id: 'r2',
      competition: { format: 'SINGLE_ELIMINATION' },
    } as never)
    const res = makeRes()
    await matchHandler(
      makeReq('PUT', {
        query: { id: 'c1', matchId: 'm1' },
        body: { status: 'FINISHED', score1: 1, score2: 0, winnerId: 'r-lain' },
      }),
      res as never
    )
    expect(res._status).toBe(400)
    expect(prisma.match.update).not.toHaveBeenCalled()
  })
})
