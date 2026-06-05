import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  default: {
    follow: {
      create:     vi.fn(),
      deleteMany: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
    },
    activityFeed: {
      create: vi.fn(),
    },
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import handler from '@/pages/api/users/[userId]/follow'

// Helper: buat mock req/res seperti Next.js Pages API
const makeReqRes = (method: string, userId: string) => {
  const req = {
    method,
    query: { userId },
  } as unknown as NextApiRequest

  const res = {
    status: vi.fn().mockReturnThis(),
    json:   vi.fn().mockReturnThis(),
  } as unknown as NextApiResponse

  return { req, res }
}

const SESSION_USER  = { id: 'user-me',     name: 'Saya',      role: 'USER'  }
const SESSION_ADMIN = { id: 'user-admin',  name: 'Admin',     role: 'ADMIN' }
const TARGET_USER   = { id: 'user-target', name: 'Target',    role: 'USER'  }

describe('POST /api/users/[userId]/follow', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('mengembalikan 401 jika tidak login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const { req, res } = makeReqRes('POST', TARGET_USER.id)
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('mengembalikan 400 jika mencoba follow diri sendiri', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes('POST', SESSION_USER.id) // same id
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('mengembalikan 201 dan { following: true } saat berhasil follow', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.follow.create).mockResolvedValue({} as never)
    vi.mocked(prisma.user.findUnique).mockResolvedValue(TARGET_USER as never)
    vi.mocked(prisma.activityFeed.create).mockResolvedValue({} as never)

    const { req, res } = makeReqRes('POST', TARGET_USER.id)
    await handler(req, res)

    expect(res.status).toHaveBeenCalledWith(201)
    expect(res.json).toHaveBeenCalledWith({ following: true })
    expect(prisma.follow.create).toHaveBeenCalledWith({
      data: { followerId: SESSION_USER.id, followingId: TARGET_USER.id },
    })
  })

  it('mengembalikan 409 jika sudah follow', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.follow.create).mockRejectedValue(
      Object.assign(new Error('Unique constraint'), { code: 'P2002' })
    )
    vi.mocked(prisma.user.findUnique).mockResolvedValue(TARGET_USER as never)

    const { req, res } = makeReqRes('POST', TARGET_USER.id)
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(409)
  })
})

describe('DELETE /api/users/[userId]/follow', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('mengembalikan 401 jika tidak login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const { req, res } = makeReqRes('DELETE', TARGET_USER.id)
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('mengembalikan 200 dan { following: false } saat berhasil unfollow', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.follow.deleteMany).mockResolvedValue({ count: 1 } as never)

    const { req, res } = makeReqRes('DELETE', TARGET_USER.id)
    await handler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ following: false })
    expect(prisma.follow.deleteMany).toHaveBeenCalledWith({
      where: { followerId: SESSION_USER.id, followingId: TARGET_USER.id },
    })
  })
})

describe('Method tidak diizinkan', () => {
  it('mengembalikan 405 untuk PATCH', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    const { req, res } = makeReqRes('PATCH', TARGET_USER.id)
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(405)
  })
})
