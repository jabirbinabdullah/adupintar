import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  default: {
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    team: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    kelas: {
      findUnique: vi.fn(),
    },
    // Bentuk interaktif $transaction(async (tx) => ...) — di test, tx dan
    // prisma top-level adalah objek yang sama sehingga mock method di atas
    // tetap kepakai di dalam callback.
    $transaction: vi.fn(),
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import handler from '@/pages/api/teams/create'

const makeReqRes = (body?: unknown) => {
  const req = { method: 'POST', query: {}, body: body ?? {} } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as NextApiResponse
  return { req, res }
}

const SESSION_USER = { id: 'user-1', role: 'USER' }
const SESSION_ADMIN = { id: 'admin-1', role: 'ADMIN' }

beforeEach(() => {
  vi.clearAllMocks()
  // Callback form: jalankan fn dengan prisma sebagai tx
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: unknown) => {
    return (fn as (tx: typeof prisma) => unknown)(prisma)
  })
})

describe('POST /api/teams/create — tim manual (self-service)', () => {
  it('mengembalikan 401 jika tidak login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const { req, res } = makeReqRes({ name: 'Tim Hebat' })
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('mengembalikan 400 jika user sudah punya tim', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: 'user-1',
      teamId: 'team-existing',
    } as never)

    const { req, res } = makeReqRes({ name: 'Tim Hebat' })
    await handler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('mengembalikan 409 jika nama tim sudah dipakai', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 'user-1', teamId: null } as never)
    vi.mocked(prisma.team.findUnique).mockResolvedValue({ id: 'team-x' } as never)

    const { req, res } = makeReqRes({ name: 'Tim Hebat' })
    await handler(req, res)

    expect(res.status).toHaveBeenCalledWith(409)
  })

  it('membuat tim baru dan mengembalikan 201', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 'user-1', teamId: null } as never)
    vi.mocked(prisma.team.findUnique).mockResolvedValue(null as never)
    const newTeam = { id: 'team-1', name: 'Tim Hebat', leaderId: 'user-1' }
    vi.mocked(prisma.team.create).mockResolvedValue(newTeam as never)
    vi.mocked(prisma.user.update).mockResolvedValue({} as never)

    const { req, res } = makeReqRes({ name: 'Tim Hebat' })
    await handler(req, res)

    expect(res.status).toHaveBeenCalledWith(201)
    expect(res.json).toHaveBeenCalledWith({ data: newTeam })
  })
})

describe('POST /api/teams/create — tim dari kelas (admin)', () => {
  const KELAS_WITH_STUDENTS = {
    id: 'k1',
    name: '12-IPS-1',
    nickname: 'Social Squad 26',
    students: [
      { id: 'u-budi', name: 'Budi', teamId: null },
      { id: 'u-ani', name: 'Ani', teamId: null },
      { id: 'u-citra', name: 'Citra', teamId: null },
    ],
  }

  it('mengembalikan 403 jika bukan admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes({ kelasId: 'k1' })
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('mengembalikan 404 jika kelas tidak ditemukan', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.kelas.findUnique).mockResolvedValue(null as never)

    const { req, res } = makeReqRes({ kelasId: 'k-ghost' })
    await handler(req, res)

    expect(res.status).toHaveBeenCalledWith(404)
  })

  it('mengembalikan 400 jika kelas belum punya siswa', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.kelas.findUnique).mockResolvedValue({
      ...KELAS_WITH_STUDENTS,
      students: [],
    } as never)

    const { req, res } = makeReqRes({ kelasId: 'k1' })
    await handler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('mengembalikan 400 dan menyebutkan nama siswa jika sudah tergabung di tim lain', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.kelas.findUnique).mockResolvedValue({
      ...KELAS_WITH_STUDENTS,
      students: [
        { id: 'u-budi', name: 'Budi', teamId: 'team-lain' },
        { id: 'u-ani', name: 'Ani', teamId: null },
      ],
    } as never)

    const { req, res } = makeReqRes({ kelasId: 'k1' })
    await handler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
    const json = vi.mocked(res.json).mock.calls[0][0] as { error: string }
    expect(json.error).toContain('Budi')
  })

  it('mengembalikan 409 jika nama tim (dari nickname) sudah dipakai', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.kelas.findUnique).mockResolvedValue(KELAS_WITH_STUDENTS as never)
    vi.mocked(prisma.team.findUnique).mockResolvedValue({ id: 'team-x' } as never)

    const { req, res } = makeReqRes({ kelasId: 'k1' })
    await handler(req, res)

    expect(res.status).toHaveBeenCalledWith(409)
    expect(prisma.team.findUnique).toHaveBeenCalledWith({ where: { name: 'Social Squad 26' } })
  })

  it('membuat tim dari kelas: nama pakai nickname, leader dipilih alfabetis, semua siswa jadi anggota', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.kelas.findUnique).mockResolvedValue(KELAS_WITH_STUDENTS as never)
    vi.mocked(prisma.team.findUnique).mockResolvedValue(null as never)
    const newTeam = { id: 'team-1', name: 'Social Squad 26', leaderId: 'u-ani' }
    vi.mocked(prisma.team.create).mockResolvedValue(newTeam as never)
    vi.mocked(prisma.user.updateMany).mockResolvedValue({ count: 3 } as never)

    const { req, res } = makeReqRes({ kelasId: 'k1' })
    await handler(req, res)

    expect(prisma.team.create).toHaveBeenCalledWith({
      data: { name: 'Social Squad 26', leader: { connect: { id: 'u-ani' } } },
    })
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['u-budi', 'u-ani', 'u-citra'] } },
      data: { teamId: 'team-1' },
    })
    expect(res.status).toHaveBeenCalledWith(201)
    expect(res.json).toHaveBeenCalledWith({ data: newTeam })
  })

  it('memakai nama resmi kelas kalau tidak ada nickname', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.kelas.findUnique).mockResolvedValue({
      ...KELAS_WITH_STUDENTS,
      nickname: null,
    } as never)
    vi.mocked(prisma.team.findUnique).mockResolvedValue(null as never)
    vi.mocked(prisma.team.create).mockResolvedValue({ id: 'team-1', name: '12-IPS-1' } as never)
    vi.mocked(prisma.user.updateMany).mockResolvedValue({ count: 3 } as never)

    const { req, res } = makeReqRes({ kelasId: 'k1' })
    await handler(req, res)

    expect(prisma.team.findUnique).toHaveBeenCalledWith({ where: { name: '12-IPS-1' } })
  })

  it('memakai nama override dari request jika diberikan', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.kelas.findUnique).mockResolvedValue(KELAS_WITH_STUDENTS as never)
    vi.mocked(prisma.team.findUnique).mockResolvedValue(null as never)
    vi.mocked(prisma.team.create).mockResolvedValue({ id: 'team-1', name: 'Tim Kustom' } as never)
    vi.mocked(prisma.user.updateMany).mockResolvedValue({ count: 3 } as never)

    const { req, res } = makeReqRes({ kelasId: 'k1', name: 'Tim Kustom' })
    await handler(req, res)

    expect(prisma.team.findUnique).toHaveBeenCalledWith({ where: { name: 'Tim Kustom' } })
  })
})
