import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

vi.mock('@/lib/prisma', () => ({ default: { leagueStanding: { findMany: vi.fn() } } }))

import prisma from '@/lib/prisma'
import standingsHandler from '@/pages/api/competitions/[id]/standings'
import { publicMatchInclude, publicParticipantInclude } from '@/lib/publicParticipant'

const makeRes = () =>
  ({
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  }) as unknown as NextApiResponse

describe('Bentuk data peserta', () => {
  beforeEach(() => vi.clearAllMocks())

  it('GET standings memakai publicParticipantInclude', async () => {
    vi.mocked(prisma.leagueStanding.findMany).mockResolvedValue([])
    await standingsHandler(
      { method: 'GET', query: { id: 'c1' } } as unknown as NextApiRequest,
      makeRes()
    )
    const args = vi.mocked(prisma.leagueStanding.findMany).mock.calls[0][0]
    expect(args?.include?.registration).toEqual({ include: publicParticipantInclude })
  })

  it('select peserta & match hanya memuat id, nama, dan avatar', () => {
    expect(Object.keys(publicParticipantInclude.user.select).sort()).toEqual([
      'avatarUrl',
      'id',
      'name',
    ])
    for (const side of Object.values(publicMatchInclude)) {
      expect(side.include).toBe(publicParticipantInclude)
    }
  })
})
