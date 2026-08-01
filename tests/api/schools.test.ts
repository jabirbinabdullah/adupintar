import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  default: {
    school: {
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    kelas: {
      count: vi.fn(),
    },
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import indexHandler from '@/pages/api/admin/schools/index'
import idHandler from '@/pages/api/admin/schools/[id]'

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

describe('GET /api/admin/schools', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mengembalikan 401 jika tidak login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const { req, res } = makeReqRes('GET')
    await indexHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('mengembalikan 403 jika bukan admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes('GET')
    await indexHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('mengembalikan 200 dengan daftar sekolah', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    const schools = [
      { id: 's1', name: 'SMA 1', npsn: null, address: null, _count: { kelasList: 2 } },
    ]
    vi.mocked(prisma.school.findMany).mockResolvedValue(schools as never)

    const { req, res } = makeReqRes('GET')
    await indexHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ data: schools })
  })
})

describe('POST /api/admin/schools', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mengembalikan 400 jika nama terlalu pendek', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    const { req, res } = makeReqRes('POST', {}, { name: 'SM' })
    await indexHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('membuat sekolah baru dan mengembalikan 201', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    const created = { id: 's1', name: 'SMA Negeri 1', npsn: null, address: null }
    vi.mocked(prisma.school.create).mockResolvedValue(created as never)

    const { req, res } = makeReqRes('POST', {}, { name: 'SMA Negeri 1' })
    await indexHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(201)
    expect(res.json).toHaveBeenCalledWith({ data: created })
  })

  it('mengembalikan 405 untuk method lain', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    const { req, res } = makeReqRes('DELETE')
    await indexHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(405)
  })
})

describe('PATCH /api/admin/schools/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mengupdate sekolah dan mengembalikan 200', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    const updated = { id: 's1', name: 'SMA Baru' }
    vi.mocked(prisma.school.update).mockResolvedValue(updated as never)

    const { req, res } = makeReqRes('PATCH', { id: 's1' }, { name: 'SMA Baru' })
    await idHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ data: updated })
  })
})

describe('DELETE /api/admin/schools/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('menolak hapus jika sekolah masih punya kelas', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.kelas.count).mockResolvedValue(3 as never)

    const { req, res } = makeReqRes('DELETE', { id: 's1' })
    await idHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
    expect(prisma.school.delete).not.toHaveBeenCalled()
  })

  it('menghapus sekolah jika tidak ada kelas terkait', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.kelas.count).mockResolvedValue(0 as never)
    vi.mocked(prisma.school.delete).mockResolvedValue({} as never)

    const { req, res } = makeReqRes('DELETE', { id: 's1' })
    await idHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(prisma.school.delete).toHaveBeenCalledWith({ where: { id: 's1' } })
  })
})
