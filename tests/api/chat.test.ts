import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  default: {
    chatMessage: {
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import chatHandler from '@/pages/api/competitions/[id]/chat'
import deleteHandler from '@/pages/api/competitions/[id]/chat/[messageId]'

const makeReqRes = (method: string, query: Record<string, string>, body?: unknown) => {
  const req = {
    method,
    query,
    body: body ?? {},
    // Socket.io server tidak tersedia di test
    socket: { server: { io: null } },
  } as unknown as NextApiRequest

  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    socket: { server: { io: null } },
  } as unknown as NextApiResponse

  return { req, res }
}

const SESSION_USER = { id: 'user-1', name: 'Budi', role: 'USER' }
const SESSION_ADMIN = { id: 'admin-1', name: 'Admin', role: 'ADMIN' }
const COMP_ID = 'comp-abc'
const MSG_ID = 'msg-xyz'

const MOCK_MESSAGES = [
  {
    id: MSG_ID,
    content: 'Halo!',
    createdAt: new Date(),
    deleted: false,
    competitionId: COMP_ID,
    userId: SESSION_USER.id,
    user: { id: SESSION_USER.id, name: SESSION_USER.name, avatarUrl: null },
  },
]

// ─── GET chat ─────────────────────────────────────────────────────────────────
describe('GET /api/competitions/[id]/chat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mengembalikan 401 jika tidak login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const { req, res } = makeReqRes('GET', { id: COMP_ID })
    await chatHandler(req, res as never)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('mengembalikan 200 dengan array pesan', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.chatMessage.findMany).mockResolvedValue(MOCK_MESSAGES as never)

    const { req, res } = makeReqRes('GET', { id: COMP_ID })
    await chatHandler(req, res as never)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ data: MOCK_MESSAGES })
    // Pastikan hanya pesan yang belum dihapus
    expect(prisma.chatMessage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { competitionId: COMP_ID, deleted: false } })
    )
  })
})

// ─── POST chat ────────────────────────────────────────────────────────────────
describe('POST /api/competitions/[id]/chat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mengembalikan 401 jika tidak login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const { req, res } = makeReqRes('POST', { id: COMP_ID }, { content: 'Hi' })
    await chatHandler(req, res as never)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('mengembalikan 400 jika konten kosong', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes('POST', { id: COMP_ID }, { content: '' })
    await chatHandler(req, res as never)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('mengembalikan 400 jika konten melebihi 500 karakter', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes('POST', { id: COMP_ID }, { content: 'x'.repeat(501) })
    await chatHandler(req, res as never)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('mengembalikan 201 dan pesan baru saat berhasil', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.chatMessage.create).mockResolvedValue(MOCK_MESSAGES[0] as never)

    const { req, res } = makeReqRes('POST', { id: COMP_ID }, { content: 'Halo!' })
    await chatHandler(req, res as never)

    expect(res.status).toHaveBeenCalledWith(201)
    expect(res.json).toHaveBeenCalledWith({ data: MOCK_MESSAGES[0] })
    expect(prisma.chatMessage.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { competitionId: COMP_ID, userId: SESSION_USER.id, content: 'Halo!' },
      })
    )
  })

  it('men-trim whitespace dari konten pesan', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.chatMessage.create).mockResolvedValue(MOCK_MESSAGES[0] as never)

    const { req, res } = makeReqRes('POST', { id: COMP_ID }, { content: '  Halo!  ' })
    await chatHandler(req, res as never)

    expect(prisma.chatMessage.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ content: 'Halo!' }),
      })
    )
  })
})

// ─── DELETE chat message (admin) ──────────────────────────────────────────────
describe('DELETE /api/competitions/[id]/chat/[messageId]', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mengembalikan 401 jika tidak login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const { req, res } = makeReqRes('DELETE', { id: COMP_ID, messageId: MSG_ID })
    await deleteHandler(req, res as never)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('mengembalikan 403 jika bukan admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes('DELETE', { id: COMP_ID, messageId: MSG_ID })
    await deleteHandler(req, res as never)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('mengembalikan 200 dan soft-delete pesan jika admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.chatMessage.update).mockResolvedValue({} as never)

    const { req, res } = makeReqRes('DELETE', { id: COMP_ID, messageId: MSG_ID })
    await deleteHandler(req, res as never)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ ok: true })
    expect(prisma.chatMessage.update).toHaveBeenCalledWith({
      where: { id: MSG_ID },
      data: { deleted: true },
    })
  })

  it('mengembalikan 405 untuk metode selain DELETE', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    const { req, res } = makeReqRes('POST', { id: COMP_ID, messageId: MSG_ID })
    await deleteHandler(req, res as never)
    expect(res.status).toHaveBeenCalledWith(405)
  })
})
