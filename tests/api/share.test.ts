import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('@/lib/prisma', () => ({
  default: {
    competition: {
      findUnique: vi.fn(),
    },
  },
}))

vi.mock('@/lib/shareImage', () => ({
  generateShareImageUrl: vi
    .fn()
    .mockReturnValue('https://res.cloudinary.com/demo/image/upload/test.jpg'),
}))

import prisma from '@/lib/prisma'
import handler from '@/pages/api/competitions/[id]/share'

const makeReqRes = (method: string, id: string) => {
  const req = { method, query: { id } } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as NextApiResponse
  return { req, res }
}

const COMP_ID = 'comp-se-1'

const MOCK_COMPETITION_FINISHED = {
  id: COMP_ID,
  name: 'Turnamen Test SE',
  matches: [
    {
      id: 'match-1',
      status: 'FINISHED',
      winnerId: 'reg-1',
      round: 1,
      winner: {
        user: { name: 'Pemain Satu' },
        team: null,
      },
    },
  ],
}

const MOCK_COMPETITION_NO_MATCHES = {
  id: COMP_ID,
  name: 'Turnamen Kosong',
  matches: [],
}

describe('GET /api/competitions/[id]/share', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mengembalikan 405 untuk metode selain GET', async () => {
    const { req, res } = makeReqRes('POST', COMP_ID)
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(405)
  })

  it('mengembalikan 404 jika kompetisi tidak ditemukan', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue(null)
    const { req, res } = makeReqRes('GET', COMP_ID)
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(404)
  })

  it('mengembalikan 200 dengan nama pemenang yang benar', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue(MOCK_COMPETITION_FINISHED as never)
    const { req, res } = makeReqRes('GET', COMP_ID)
    await handler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    const json = vi.mocked(res.json).mock.calls[0][0]
    expect(json.data.competitionName).toBe('Turnamen Test SE')
    expect(json.data.winnerName).toBe('Pemain Satu')
  })

  it('mengembalikan imageUrl dari generateShareImageUrl', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue(MOCK_COMPETITION_FINISHED as never)
    const { req, res } = makeReqRes('GET', COMP_ID)
    await handler(req, res)

    const json = vi.mocked(res.json).mock.calls[0][0]
    expect(json.data.imageUrl).toBe('https://res.cloudinary.com/demo/image/upload/test.jpg')
  })

  it('twitterUrl mengandung nama kompetisi dan pemenang yang di-encode', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue(MOCK_COMPETITION_FINISHED as never)
    const { req, res } = makeReqRes('GET', COMP_ID)
    await handler(req, res)

    const json = vi.mocked(res.json).mock.calls[0][0]
    expect(json.data.twitterUrl).toContain('twitter.com/intent/tweet')
    expect(json.data.twitterUrl).toContain('Pemain%20Satu')
  })

  it('shareUrl mengandung ID kompetisi', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue(MOCK_COMPETITION_FINISHED as never)
    const { req, res } = makeReqRes('GET', COMP_ID)
    await handler(req, res)

    const json = vi.mocked(res.json).mock.calls[0][0]
    expect(json.data.shareUrl).toContain(COMP_ID)
  })

  it('menampilkan "TBD" sebagai pemenang jika belum ada match selesai', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue(MOCK_COMPETITION_NO_MATCHES as never)
    const { req, res } = makeReqRes('GET', COMP_ID)
    await handler(req, res)

    const json = vi.mocked(res.json).mock.calls[0][0]
    expect(json.data.winnerName).toBe('TBD')
  })
})
