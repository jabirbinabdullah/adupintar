import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'
import * as XLSX from 'xlsx'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  default: {
    assessment: { findUnique: vi.fn() },
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import exportHandler from '@/pages/api/admin/assessments/[id]/export'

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

const SESSION_ADMIN = { id: 'admin-1', role: 'ADMIN' }

beforeEach(() => {
  vi.clearAllMocks()
})

describe('GET /api/admin/assessments/[id]/export', () => {
  it('mengembalikan 403 jika bukan admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: 'u1', role: 'USER' } } as never)
    const { req, res } = makeReqRes({ id: 'a1' })
    await exportHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('mengembalikan 404 jika ujian tidak ditemukan', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue(null as never)

    const { req, res } = makeReqRes({ id: 'a-ghost' })
    await exportHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(404)
  })

  it('mengirim file xlsx dengan sheet Info Ujian dan Rekap Nilai', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({
      id: 'a1',
      title: 'Ujian Harian Bab 3',
      type: 'HARIAN',
      status: 'PUBLISHED',
      windowStart: new Date('2026-08-02T08:00:00.000Z'),
      windowEnd: new Date('2026-08-02T10:00:00.000Z'),
      durationMinutes: 60,
      _count: { questions: 5 },
      attempts: [
        {
          id: 'att-1',
          status: 'SUBMITTED',
          score: 40,
          startedAt: new Date('2026-08-02T08:05:00.000Z'),
          submittedAt: new Date('2026-08-02T08:45:00.000Z'),
          user: { name: 'Budi', email: 'budi@x.com', kelas: { name: '12-IPS-1', nickname: null } },
          _count: { cheatEvents: 0, answers: 0 },
        },
      ],
    } as never)

    const { req, res } = makeReqRes({ id: 'a1' })
    await exportHandler(req, res)

    expect(res.setHeader).toHaveBeenCalledWith(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    )
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.send).toHaveBeenCalledOnce()

    const buffer = vi.mocked(res.send).mock.calls[0][0] as Buffer
    const wb = XLSX.read(buffer, { type: 'buffer' })
    expect(wb.SheetNames).toEqual(['Info Ujian', 'Rekap Nilai'])

    const rekap = XLSX.utils.sheet_to_json<string[]>(wb.Sheets['Rekap Nilai'], { header: 1 })
    expect(rekap[1]).toContain('Budi')
  })

  it('menulis Penilaian "-" untuk attempt yang masih dikerjakan', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({
      title: 'Ujian',
      _count: { questions: 1 },
      attempts: [
        {
          status: 'IN_PROGRESS',
          score: null,
          user: { name: 'Budi', email: 'budi@x.com', kelas: null },
          _count: { cheatEvents: 0, answers: 0 },
        },
      ],
    } as never)

    const { req, res } = makeReqRes({ id: 'a1' })
    await exportHandler(req, res)

    const buffer = vi.mocked(res.send).mock.calls[0][0] as Buffer
    const sheet = XLSX.read(buffer, { type: 'buffer' }).Sheets['Rekap Nilai']
    const [header, budi] = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 })
    expect(budi[header.indexOf('Penilaian')]).toBe('-')
  })
})
