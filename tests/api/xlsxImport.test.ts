import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'
import * as XLSX from 'xlsx'

// ─── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))

vi.mock('@/lib/prisma', () => ({
  default: {
    category: { findMany: vi.fn() },
    question: { create: vi.fn() },
  },
}))

import handler from '@/pages/api/admin/questions/import'
import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeRes(): NextApiResponse & { _status: number; _json: unknown } {
  const res = {
    _status: 0,
    _json: undefined as unknown,
    status(code: number) {
      this._status = code
      return this
    },
    json(data: unknown) {
      this._json = data
      return this
    },
  }
  return res as unknown as NextApiResponse & { _status: number; _json: unknown }
}

function makeReq(body: unknown, method = 'POST'): NextApiRequest {
  return { method, body, headers: {} } as unknown as NextApiRequest
}

/** Bangun base64 XLSX dari array of objects */
function buildXlsxBase64(rows: Record<string, unknown>[]): string {
  const ws = XLSX.utils.json_to_sheet(rows)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1')
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer
  return buf.toString('base64')
}

const VALID_ROW = {
  content: 'Ibu kota Indonesia?',
  type: 'MULTIPLE_CHOICE',
  difficulty: 'EASY',
  points: 1,
  category: 'Pengetahuan Umum',
  option_a: 'Jakarta',
  option_b: 'Bandung',
  option_c: 'Surabaya',
  option_d: 'Medan',
  correct_answer: 'A',
  explanation: 'Jakarta adalah ibu kota',
  tags: 'indonesia,geografi',
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('POST /api/admin/questions/import', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getServerSession).mockResolvedValue({
      user: { id: 'admin-1', role: 'ADMIN', email: 'admin@test.com', name: 'Admin' },
    } as never)
    vi.mocked(prisma.category.findMany).mockResolvedValue([
      { id: 'cat-1', name: 'Pengetahuan Umum' },
    ] as never)
    vi.mocked(prisma.question.create).mockResolvedValue({ id: 'q-1' } as never)
  })

  it('menolak method selain POST', async () => {
    const res = makeRes()
    await handler(makeReq({}, 'GET'), res)
    expect(res._status).toBe(405)
  })

  it('menolak request tanpa sesi login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const res = makeRes()
    await handler(makeReq({ fileBase64: 'x' }), res)
    expect(res._status).toBe(401)
  })

  it('menolak user bukan admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue({
      user: { id: 'u-1', role: 'USER' },
    } as never)
    const res = makeRes()
    await handler(makeReq({ fileBase64: 'x' }), res)
    expect(res._status).toBe(403)
  })

  it('menolak request tanpa fileBase64', async () => {
    const res = makeRes()
    await handler(makeReq({}), res)
    expect(res._status).toBe(400)
  })

  it('menolak file bukan XLSX (base64 acak) dengan status 400', async () => {
    const res = makeRes()
    await handler(makeReq({ fileBase64: 'bukan-xlsx' }), res)
    // Library XLSX membaca base64 acak sebagai workbook kosong — tetap 400
    expect(res._status).toBe(400)
  })

  it('menolak file XLSX kosong (tanpa baris data)', async () => {
    const base64 = buildXlsxBase64([])
    const res = makeRes()
    await handler(makeReq({ fileBase64: base64 }), res)
    expect(res._status).toBe(400)
    expect((res._json as { error: string }).error).toMatch(/kosong/i)
  })

  it('mengimpor satu baris valid dan mengembalikan 1 inserted', async () => {
    const base64 = buildXlsxBase64([VALID_ROW])
    const res = makeRes()
    await handler(makeReq({ fileBase64: base64 }), res)
    expect(res._status).toBe(200)
    const data = (res._json as { data: { inserted: number; failed: number } }).data
    expect(data.inserted).toBe(1)
    expect(data.failed).toBe(0)
  })

  it('mencatat error untuk baris dengan tipe tidak valid', async () => {
    const badRow = { ...VALID_ROW, type: 'PILGAN' }
    const base64 = buildXlsxBase64([badRow])
    const res = makeRes()
    await handler(makeReq({ fileBase64: base64 }), res)
    expect(res._status).toBe(200)
    const data = (
      res._json as {
        data: { inserted: number; failed: number; errors: { row: number; message: string }[] }
      }
    ).data
    expect(data.inserted).toBe(0)
    expect(data.failed).toBe(1)
    expect(data.errors[0].message).toMatch(/tipe tidak valid/i)
  })

  it('mencatat error untuk kategori tidak ditemukan', async () => {
    const badRow = { ...VALID_ROW, category: 'Kategori Fiktif' }
    const base64 = buildXlsxBase64([badRow])
    const res = makeRes()
    await handler(makeReq({ fileBase64: base64 }), res)
    const data = (res._json as { data: { failed: number; errors: { message: string }[] } }).data
    expect(data.failed).toBe(1)
    expect(data.errors[0].message).toMatch(/kategori tidak ditemukan/i)
  })

  it('mencatat error untuk difficulty tidak valid', async () => {
    const badRow = { ...VALID_ROW, difficulty: 'EXPERT' }
    const base64 = buildXlsxBase64([badRow])
    const res = makeRes()
    await handler(makeReq({ fileBase64: base64 }), res)
    const data = (res._json as { data: { failed: number; errors: { message: string }[] } }).data
    expect(data.failed).toBe(1)
    expect(data.errors[0].message).toMatch(/difficulty tidak valid/i)
  })

  it('mencatat error jika MULTIPLE_CHOICE tidak punya option_a/b', async () => {
    const badRow = { ...VALID_ROW, option_a: '', option_b: '' }
    const base64 = buildXlsxBase64([badRow])
    const res = makeRes()
    await handler(makeReq({ fileBase64: base64 }), res)
    const data = (res._json as { data: { failed: number } }).data
    expect(data.failed).toBe(1)
  })

  it('memproses campuran baris valid dan invalid dengan benar', async () => {
    const rows = [
      VALID_ROW,
      { ...VALID_ROW, type: 'INVALID' },
      { ...VALID_ROW, content: 'Soal kedua yang valid', correct_answer: 'B' },
    ]
    const base64 = buildXlsxBase64(rows)
    const res = makeRes()
    await handler(makeReq({ fileBase64: base64 }), res)
    const data = (res._json as { data: { total: number; inserted: number; failed: number } }).data
    expect(data.total).toBe(3)
    expect(data.inserted).toBe(2)
    expect(data.failed).toBe(1)
  })

  it('TRUE_FALSE menerima "benar"/"salah" (case-insensitive)', async () => {
    const tfRow = {
      content: 'Bumi mengelilingi matahari?',
      type: 'TRUE_FALSE',
      difficulty: 'EASY',
      points: 1,
      category: 'Pengetahuan Umum',
      correct_answer: 'Benar',
    }
    const base64 = buildXlsxBase64([tfRow])
    const res = makeRes()
    await handler(makeReq({ fileBase64: base64 }), res)
    const data = (res._json as { data: { inserted: number } }).data
    expect(data.inserted).toBe(1)
  })
})
