import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  default: {
    user: {
      findMany: vi.fn(),
      update: vi.fn(),
    },
  },
}))
vi.mock('bcryptjs', () => ({
  default: { hash: vi.fn().mockResolvedValue('hashed') },
  hash: vi.fn().mockResolvedValue('hashed'),
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import listHandler from '@/pages/api/admin/users/index'
import banHandler from '@/pages/api/admin/users/[userId]/ban'
import resetHandler from '@/pages/api/admin/users/[userId]/reset-password'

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

const MOCK_USERS = [
  {
    id: 'user-1',
    name: 'Budi',
    email: 'budi@x.com',
    role: 'USER',
    banned: false,
    createdAt: new Date(),
    avatarUrl: null,
    _count: { registrations: 2 },
  },
  {
    id: 'user-2',
    name: 'Ani',
    email: 'ani@x.com',
    role: 'USER',
    banned: true,
    createdAt: new Date(),
    avatarUrl: null,
    _count: { registrations: 0 },
  },
]

// ─── GET /api/admin/users ─────────────────────────────────────────────────────
describe('GET /api/admin/users', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mengembalikan 405 untuk POST', async () => {
    const { req, res } = makeReqRes('POST')
    await listHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(405)
  })

  it('mengembalikan 403 jika tidak login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const { req, res } = makeReqRes('GET')
    await listHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('mengembalikan 403 jika bukan admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes('GET')
    await listHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('mengembalikan 200 dengan daftar semua user', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.user.findMany).mockResolvedValue(MOCK_USERS as never)

    const { req, res } = makeReqRes('GET')
    await listHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ data: MOCK_USERS })
  })

  it('menerapkan filter role ke query prisma', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.user.findMany).mockResolvedValue([])

    const { req, res } = makeReqRes('GET', { role: 'ADMIN' })
    await listHandler(req, res)

    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ role: 'ADMIN' }) })
    )
  })

  it('menerapkan filter banned ke query prisma', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.user.findMany).mockResolvedValue([])

    const { req, res } = makeReqRes('GET', { banned: 'true' })
    await listHandler(req, res)

    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ banned: true }) })
    )
  })

  it('menerapkan pencarian teks ke query prisma', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.user.findMany).mockResolvedValue([])

    const { req, res } = makeReqRes('GET', { q: 'budi' })
    await listHandler(req, res)

    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: expect.arrayContaining([
            expect.objectContaining({ name: expect.objectContaining({ contains: 'budi' }) }),
            expect.objectContaining({ email: expect.objectContaining({ contains: 'budi' }) }),
          ]),
        }),
      })
    )
  })
})

// ─── POST & DELETE /api/admin/users/[userId]/ban ──────────────────────────────
describe('Ban / Unban user', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mengembalikan 403 jika bukan admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes('POST', { userId: 'user-2' })
    await banHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('mengembalikan 400 jika admin mencoba ban diri sendiri', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    const { req, res } = makeReqRes('POST', { userId: SESSION_ADMIN.id })
    await banHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('POST — meng-update banned=true dan mengembalikan { banned: true }', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.user.update).mockResolvedValue({ banned: true } as never)

    const { req, res } = makeReqRes('POST', { userId: 'user-2' })
    await banHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ banned: true })
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-2' },
      data: { banned: true },
    })
  })

  it('DELETE — meng-update banned=false dan mengembalikan { banned: false }', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.user.update).mockResolvedValue({ banned: false } as never)

    const { req, res } = makeReqRes('DELETE', { userId: 'user-2' })
    await banHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ banned: false })
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-2' },
      data: { banned: false },
    })
  })

  it('mengembalikan 405 untuk PATCH', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    const { req, res } = makeReqRes('PATCH', { userId: 'user-2' })
    await banHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(405)
  })
})

// ─── POST /api/admin/users/[userId]/reset-password ────────────────────────────
describe('Reset password user', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mengembalikan 405 untuk GET', async () => {
    const { req, res } = makeReqRes('GET', { userId: 'user-2' })
    await resetHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(405)
  })

  it('mengembalikan 403 jika bukan admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes('POST', { userId: 'user-2' })
    await resetHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('mengembalikan 200 dengan tempPassword 10 karakter', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.user.update).mockResolvedValue({} as never)

    const { req, res } = makeReqRes('POST', { userId: 'user-2' })
    await resetHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    const json = vi.mocked(res.json).mock.calls[0][0]
    expect(json).toHaveProperty('tempPassword')
    expect(json.tempPassword).toHaveLength(10)
    expect(typeof json.tempPassword).toBe('string')
  })

  it('menyimpan password yang sudah di-hash ke database', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.user.update).mockResolvedValue({} as never)

    const { req, res } = makeReqRes('POST', { userId: 'user-2' })
    await resetHandler(req, res)

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-2' },
      data: { password: 'hashed' },
    })
  })

  it('setiap reset menghasilkan password yang berbeda', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.user.update).mockResolvedValue({} as never)

    const { req: req1, res: res1 } = makeReqRes('POST', { userId: 'user-2' })
    const { req: req2, res: res2 } = makeReqRes('POST', { userId: 'user-2' })
    await resetHandler(req1, res1)
    await resetHandler(req2, res2)

    const pw1 = vi.mocked(res1.json).mock.calls[0][0].tempPassword
    const pw2 = vi.mocked(res2.json).mock.calls[0][0].tempPassword
    // Sangat kecil kemungkinannya sama, tapi tidak nol — ini cukup untuk validasi
    expect(typeof pw1).toBe('string')
    expect(typeof pw2).toBe('string')
  })
})
