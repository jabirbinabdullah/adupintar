import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'
import * as XLSX from 'xlsx'

vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  default: {
    competition: { findUnique: vi.fn() },
    questionAnswer: { findMany: vi.fn().mockResolvedValue([]) },
    question: { findMany: vi.fn().mockResolvedValue([]) },
    userDemographics: { findMany: vi.fn().mockResolvedValue([]) },
    demographicsSnapshot: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({ tables: [] }),
    },
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import exportHandler from '@/pages/api/admin/competitions/[id]/export'
import templateHandler from '@/pages/api/admin/questions/template'

const makeReqRes = (query: Record<string, string> = {}) => {
  const req = { method: 'GET', query } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    setHeader: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
  } as unknown as NextApiResponse
  return { req, res }
}

const readSent = (res: NextApiResponse) =>
  XLSX.read(vi.mocked(res.send).mock.calls[0][0] as Buffer, { type: 'buffer' })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.questionAnswer.findMany).mockResolvedValue([])
  vi.mocked(prisma.question.findMany).mockResolvedValue([])
  vi.mocked(prisma.userDemographics.findMany).mockResolvedValue([])
  vi.mocked(getServerSession).mockResolvedValue({ user: { id: 'a1', role: 'ADMIN' } } as never)
})

describe('unduhan xlsx', () => {
  it('template impor soal bisa dibaca ulang', async () => {
    const { req, res } = makeReqRes()
    await templateHandler(req, res)

    const wb = readSent(res)
    expect(wb.SheetNames).toEqual(['Soal', 'Petunjuk'])
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets['Soal'])
    expect(rows).toHaveLength(3)
    expect(rows[0]).toMatchObject({ type: 'MULTIPLE_CHOICE', correct_answer: 'A', points: 1 })
  })

  it('ekspor kompetisi bisa dibaca ulang', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue({
      name: 'Cerdas Cermat',
      type: 'INDIVIDUAL',
      format: 'SINGLE_ELIMINATION',
      status: 'FINISHED',
      createdAt: new Date('2026-08-02T08:00:00.000Z'),
      updatedAt: new Date('2026-08-02T10:00:00.000Z'),
      registrations: [
        {
          user: { id: 'u1', name: 'Budi', email: 'budi@x.com' },
          team: null,
          createdAt: new Date(),
        },
      ],
      matches: [],
      standings: [],
    } as never)

    const { req, res } = makeReqRes({ id: 'c1' })
    await exportHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    const wb = readSent(res)
    expect(wb.SheetNames).toEqual([
      'Info Kompetisi',
      'Peserta',
      'Hasil Match',
      'Performa Peserta',
      'Analisis Soal',
      'Profil Peserta',
    ])
    const peserta = XLSX.utils.sheet_to_json<string[]>(wb.Sheets['Peserta'], { header: 1 })
    expect(peserta[1]).toContain('Budi')
  })
})
