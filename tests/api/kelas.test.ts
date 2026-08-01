import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  default: {
    kelas: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    school: {
      findUnique: vi.fn(),
    },
    user: {
      count: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import indexHandler from '@/pages/api/admin/kelas/index'
import idHandler from '@/pages/api/admin/kelas/[id]'
import studentsHandler from '@/pages/api/admin/kelas/[id]/students'

const makeReqRes = (method: string, query: Record<string, string> = {}, body?: unknown) => {
  const req = { method, query, body: body ?? {} } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as NextApiResponse
  return { req, res }
}

const SESSION_USER = { id: 'user-1', role: 'USER' }
const SESSION_ADMIN = { id: 'admin-1', role: 'ADMIN' }

describe('GET /api/admin/kelas', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mengembalikan 403 jika bukan admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes('GET')
    await indexHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('mengembalikan 200 dengan daftar kelas', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    const kelasList = [
      {
        id: 'k1',
        name: '12-IPS-1',
        nickname: 'Social Squad 26',
        gradeLevel: 12,
        school: { id: 's1', name: 'SMA 1' },
        _count: { students: 3 },
      },
    ]
    vi.mocked(prisma.kelas.findMany).mockResolvedValue(kelasList as never)

    const { req, res } = makeReqRes('GET')
    await indexHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ data: kelasList })
  })
})

describe('POST /api/admin/kelas', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mengembalikan 400 jika validasi gagal (gradeLevel di luar rentang)', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    const { req, res } = makeReqRes(
      'POST',
      {},
      { name: '12-IPS-1', gradeLevel: 20, schoolId: 's1' }
    )
    await indexHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('mengembalikan 400 jika sekolah tidak ditemukan', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.school.findUnique).mockResolvedValue(null as never)

    const { req, res } = makeReqRes(
      'POST',
      {},
      { name: '12-IPS-1', gradeLevel: 12, schoolId: 's-ghost' }
    )
    await indexHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
    expect(prisma.kelas.create).not.toHaveBeenCalled()
  })

  it('membuat kelas baru dengan nickname dan mengembalikan 201', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.school.findUnique).mockResolvedValue({ id: 's1', name: 'SMA 1' } as never)
    const created = {
      id: 'k1',
      name: '12-IPS-1',
      nickname: 'Social Squad 26',
      gradeLevel: 12,
      schoolId: 's1',
    }
    vi.mocked(prisma.kelas.create).mockResolvedValue(created as never)

    const { req, res } = makeReqRes(
      'POST',
      {},
      { name: '12-IPS-1', nickname: 'Social Squad 26', gradeLevel: 12, schoolId: 's1' }
    )
    await indexHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(201)
    expect(res.json).toHaveBeenCalledWith({ data: created })
  })

  it('mengembalikan 409 jika nama kelas sudah ada di sekolah itu', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.school.findUnique).mockResolvedValue({ id: 's1', name: 'SMA 1' } as never)
    vi.mocked(prisma.kelas.create).mockRejectedValue(new Error('Unique constraint failed'))

    const { req, res } = makeReqRes(
      'POST',
      {},
      { name: '12-IPS-1', gradeLevel: 12, schoolId: 's1' }
    )
    await indexHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(409)
  })
})

describe('PATCH /api/admin/kelas/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mengupdate nickname dan mengembalikan 200', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    const updated = { id: 'k1', nickname: 'Social Squad 26 Reborn' }
    vi.mocked(prisma.kelas.update).mockResolvedValue(updated as never)

    const { req, res } = makeReqRes('PATCH', { id: 'k1' }, { nickname: 'Social Squad 26 Reborn' })
    await idHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ data: updated })
  })
})

describe('DELETE /api/admin/kelas/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('menolak hapus jika kelas masih punya siswa', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.user.count).mockResolvedValue(5 as never)

    const { req, res } = makeReqRes('DELETE', { id: 'k1' })
    await idHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
    expect(prisma.kelas.delete).not.toHaveBeenCalled()
  })

  it('menghapus kelas jika tidak ada siswa', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.user.count).mockResolvedValue(0 as never)
    vi.mocked(prisma.kelas.delete).mockResolvedValue({} as never)

    const { req, res } = makeReqRes('DELETE', { id: 'k1' })
    await idHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
  })
})

describe('GET /api/admin/kelas/[id]/students', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mengembalikan 404 jika kelas tidak ditemukan', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.kelas.findUnique).mockResolvedValue(null as never)

    const { req, res } = makeReqRes('GET', { id: 'k-ghost' })
    await studentsHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(404)
  })

  it('mengembalikan roster siswa kelas', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.kelas.findUnique).mockResolvedValue({ id: 'k1' } as never)
    const roster = [{ id: 'u1', name: 'Ani', email: 'ani@x.com', avatarUrl: null }]
    vi.mocked(prisma.user.findMany).mockResolvedValue(roster as never)

    const { req, res } = makeReqRes('GET', { id: 'k1' })
    await studentsHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ data: roster })
  })
})

describe('POST /api/admin/kelas/[id]/students', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mengembalikan 400 jika userIds kosong', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    const { req, res } = makeReqRes('POST', { id: 'k1' }, { userIds: [] })
    await studentsHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('menambahkan siswa (action assign) dan mengembalikan roster terbaru', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.kelas.findUnique).mockResolvedValue({ id: 'k1' } as never)
    vi.mocked(prisma.user.updateMany).mockResolvedValue({ count: 1 } as never)
    const roster = [{ id: 'u1', name: 'Ani', email: 'ani@x.com', avatarUrl: null }]
    vi.mocked(prisma.user.findMany).mockResolvedValue(roster as never)

    const { req, res } = makeReqRes('POST', { id: 'k1' }, { userIds: ['u1'], action: 'assign' })
    await studentsHandler(req, res)

    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['u1'] } },
      data: { kelasId: 'k1' },
    })
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ data: roster })
  })

  it('mengeluarkan siswa (action unassign) hanya untuk anggota kelas ini', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.kelas.findUnique).mockResolvedValue({ id: 'k1' } as never)
    vi.mocked(prisma.user.updateMany).mockResolvedValue({ count: 1 } as never)
    vi.mocked(prisma.user.findMany).mockResolvedValue([] as never)

    const { req, res } = makeReqRes('POST', { id: 'k1' }, { userIds: ['u1'], action: 'unassign' })
    await studentsHandler(req, res)

    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['u1'] }, kelasId: 'k1' },
      data: { kelasId: null },
    })
    expect(res.status).toHaveBeenCalledWith(200)
  })
})
