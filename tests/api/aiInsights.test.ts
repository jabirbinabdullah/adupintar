import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  default: { user: { update: vi.fn() } },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import handler from '@/pages/api/users/ai-insights'

const makeReqRes = (method: string, body?: unknown) => {
  const req = { method, query: {}, body: body ?? {}, headers: {} } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as NextApiResponse
  return { req, res }
}

beforeEach(() => vi.clearAllMocks())

describe('PATCH /api/users/ai-insights', () => {
  it('401 tanpa session', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null as never)
    const { req, res } = makeReqRes('PATCH', { enabled: true })
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('405 untuk method selain PATCH', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: 'u1' } } as never)
    const { req, res } = makeReqRes('POST', { enabled: true })
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(405)
  })

  it('400 jika body tidak valid', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: 'u1' } } as never)
    const { req, res } = makeReqRes('PATCH', { enabled: 'yes' })
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('mengaktifkan aiInsightsEnabled', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: 'u1' } } as never)
    const { req, res } = makeReqRes('PATCH', { enabled: true })
    await handler(req, res)

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { aiInsightsEnabled: true },
    })
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ data: { aiInsightsEnabled: true } })
  })

  it('menonaktifkan aiInsightsEnabled', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: 'u1' } } as never)
    const { req, res } = makeReqRes('PATCH', { enabled: false })
    await handler(req, res)

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { aiInsightsEnabled: false },
    })
  })
})
