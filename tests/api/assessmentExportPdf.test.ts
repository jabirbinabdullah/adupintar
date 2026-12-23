// @vitest-environment node
// Environment node wajib: di jsdom, pdfkit ter-resolve ke build browser-nya.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { inflateSync } from 'node:zlib'
import type { NextApiRequest, NextApiResponse } from 'next'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/assessment', () => ({ loadAttemptEnforceExpiry: vi.fn() }))
vi.mock('@/lib/prisma', () => ({
  default: {
    assessment: { findUnique: vi.fn() },
    assessmentAttempt: { findMany: vi.fn() },
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import { loadAttemptEnforceExpiry } from '@/lib/assessment'
import exportHandler from '@/pages/api/admin/assessments/[id]/export-pdf'

// ─── Pembaca teks PDF ─────────────────────────────────────────────────────────
// pdfkit mengompres content stream dan menulis teks sebagai string hex di dalam
// operator TJ. Hasil: satu array baris teks per halaman.
function pdfPages(pdf: Buffer): string[][] {
  const raw = pdf.toString('latin1')
  const decoder = new TextDecoder('windows-1252')
  const pages: string[][] = []
  // Potong stream persis sepanjang /Length: data terkompresi bisa berakhir
  // dengan byte 0x0D/0x0A, jadi tidak boleh dicari lewat pembatas "endstream".
  for (const match of raw.matchAll(/<<([^<>]*\/FlateDecode[^<>]*)>>\nstream\n/g)) {
    const start = match.index + match[0].length
    const length = Number(/\/Length (\d+)/.exec(match[1])?.[1])
    const content = inflateSync(pdf.subarray(start, start + length)).toString('latin1')
    if (!content.includes(' TJ')) continue
    pages.push(
      [...content.matchAll(/\[([^\]]*)\] TJ/g)].map((tj) =>
        decoder.decode(
          Buffer.from([...tj[1].matchAll(/<([0-9a-f]+)>/g)].map((h) => h[1]).join(''), 'hex')
        )
      )
    )
  }
  return pages
}

const makeReqRes = (query: Record<string, string | string[]> = {}, method = 'GET') => {
  const req = { method, query } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    setHeader: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
  } as unknown as NextApiResponse
  return { req, res }
}

const sentPdf = (res: NextApiResponse) => vi.mocked(res.send).mock.calls[0][0] as Buffer

interface AttemptSeed {
  name: string
  kelas?: string | null
  status?: 'IN_PROGRESS' | 'SUBMITTED' | 'AUTO_SUBMITTED'
  score?: number | null
  pending?: number
}

const attempt = ({
  name,
  kelas = '12-IPS-1',
  status = 'SUBMITTED',
  score = 10,
  pending = 0,
}: AttemptSeed) => ({
  status,
  score,
  user: {
    name,
    email: `${name.split(' ')[0].toLowerCase()}@sekolah.test`,
    kelas: kelas ? { name: kelas, nickname: 'Julukan Gaul' } : null,
  },
  _count: { answers: pending },
})

// Dua soal: 5 poin (override) + 15 poin bawaan soal = skor maksimal 20
const assessment = (attempts: ReturnType<typeof attempt>[]) => ({
  id: 'a1',
  title: 'Ujian Harian Bab 3',
  type: 'HARIAN',
  windowStart: new Date('2026-08-02T08:00:00.000Z'),
  windowEnd: new Date('2026-08-02T10:00:00.000Z'),
  durationMinutes: 60,
  questions: [
    { points: 5, question: { points: 1 } },
    { points: null, question: { points: 15 } },
  ],
  attempts,
})

async function exportPdf(attempts: ReturnType<typeof attempt>[]) {
  vi.mocked(prisma.assessment.findUnique).mockResolvedValue(assessment(attempts) as never)
  const { req, res } = makeReqRes({ id: 'a1' })
  await exportHandler(req, res)
  expect(res.status).toHaveBeenCalledWith(200)
  return { res, pages: pdfPages(sentPdf(res)) }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getServerSession).mockResolvedValue({
    user: { id: 'admin-1', role: 'ADMIN' },
  } as never)
  vi.mocked(prisma.assessmentAttempt.findMany).mockResolvedValue([] as never)
})

describe('GET /api/admin/assessments/[id]/export-pdf', () => {
  it('mengembalikan 405 untuk method selain GET', async () => {
    const { req, res } = makeReqRes({ id: 'a1' }, 'POST')
    await exportHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(405)
  })

  it('mengembalikan 401 jika belum login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const { req, res } = makeReqRes({ id: 'a1' })
    await exportHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('mengembalikan 403 jika bukan admin, tanpa menyentuh database', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: 'u1', role: 'USER' } } as never)
    const { req, res } = makeReqRes({ id: 'a1' })
    await exportHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(prisma.assessment.findUnique).not.toHaveBeenCalled()
  })

  it('mengembalikan 400 jika id bukan string tunggal', async () => {
    const { req, res } = makeReqRes({ id: ['a1', 'a2'] })
    await exportHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('mengembalikan 404 jika ujian tidak ditemukan', async () => {
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue(null as never)
    const { req, res } = makeReqRes({ id: 'a-ghost' })
    await exportHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(404)
  })

  it('mengirim PDF sebagai lampiran', async () => {
    const { res } = await exportPdf([attempt({ name: 'Budi Santoso' })])

    expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf')
    expect(res.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      expect.stringMatching(/^attachment; filename="ujian_Ujian_Harian_Bab_3_\d+\.pdf"$/)
    )
    expect(sentPdf(res).subarray(0, 5).toString()).toBe('%PDF-')
    expect(sentPdf(res).toString('latin1').trimEnd().endsWith('%%EOF')).toBe(true)
  })

  it('memuat info ujian dengan jam WIB dan skor maksimal dari poin soal', async () => {
    const { pages } = await exportPdf([attempt({ name: 'Budi Santoso' })])
    const text = pages.flat().join('\n')

    expect(text).toContain('REKAP NILAI UJIAN')
    expect(text).toContain('Ujian Harian Bab 3')
    expect(text).toMatch(/Jendela: .*15\.00.*17\.00 WIB/)
    expect(text).toContain('Durasi: 60 menit · Jumlah soal: 2 · Skor maksimal: 20')
  })

  it('memuat nama, kelas resmi, status, dan nilai tanpa email siswa', async () => {
    const { pages } = await exportPdf([
      attempt({ name: 'Budi Santoso', status: 'AUTO_SUBMITTED', score: 12 }),
    ])
    const text = pages.flat()

    expect(text).toContain('Budi Santoso')
    expect(text).toContain('12-IPS-1')
    expect(text).toContain('Waktu Habis')
    expect(text).toContain('12 / 20')
    expect(text).toContain('Lengkap')
    expect(text.join('\n')).not.toContain('@sekolah.test')
    expect(text.join('\n')).not.toContain('Julukan Gaul')
  })

  it('merangkum rata-rata, tertinggi, dan terendah hanya dari yang sudah selesai', async () => {
    const { pages } = await exportPdf([
      attempt({ name: 'Andi', score: 18 }),
      attempt({ name: 'Budi', score: 7 }),
      attempt({ name: 'Cici', status: 'IN_PROGRESS', score: null }),
    ])

    expect(pages.flat()).toContain(
      'Peserta: 3 · Selesai: 2 · Rata-rata: 12,5 · Tertinggi: 18 · Terendah: 7'
    )
  })

  it('mengurutkan per kelas (angka dibaca sebagai angka) lalu nama', async () => {
    const { pages } = await exportPdf([
      attempt({ name: 'Zaki', kelas: '12-IPS-10' }),
      attempt({ name: 'Tanpa Kelas', kelas: null }),
      attempt({ name: 'Wati', kelas: '12-IPS-2' }),
      attempt({ name: 'Andi', kelas: '12-IPS-2' }),
    ])
    const names = pages.flat().filter((t) => ['Zaki', 'Tanpa Kelas', 'Wati', 'Andi'].includes(t))

    expect(names).toEqual(['Andi', 'Wati', 'Zaki', 'Tanpa Kelas'])
  })

  it('menandai nilai sementara jika ada Isian Singkat yang belum dinilai', async () => {
    const { pages } = await exportPdf([attempt({ name: 'Budi', pending: 2 })])

    expect(pages.flat()).toContain('Menunggu (2)')
    expect(pages.flat().join(' ')).toContain('masih sementara')
  })

  it('tidak menilai attempt yang masih dikerjakan sebagai menunggu penilaian', async () => {
    const { pages } = await exportPdf([
      attempt({ name: 'Budi', status: 'IN_PROGRESS', score: null, pending: 2 }),
    ])
    const text = pages.flat()

    expect(text).toContain('Sedang Mengerjakan')
    expect(text.join(' ')).not.toContain('Menunggu')
    expect(text.join(' ')).not.toContain('masih sementara')
  })

  it('hanya menghitung jawaban Isian Singkat yang terisi dan belum dinilai', async () => {
    await exportPdf([])

    const args = vi.mocked(prisma.assessment.findUnique).mock.calls[0][0]
    expect(JSON.stringify(args)).toContain(
      '"answers":{"where":{"answer":{"not":null},"isCorrect":null,"question":{"type":"SHORT_ANSWER"}}}'
    )
  })

  it('mengulang header tabel di tiap halaman dan menomori halaman', async () => {
    const { pages } = await exportPdf(
      Array.from({ length: 80 }, (_, i) => attempt({ name: `Siswa ${i + 1}` }))
    )

    expect(pages.length).toBeGreaterThan(1)
    pages.forEach((page, i) => {
      expect(page).toContain('Nama')
      expect(page).toContain(`Halaman ${i + 1} dari ${pages.length}`)
    })
    expect(pages.flat()).toContain('Siswa 80')
    expect(pages.flat()).toContain('Mengetahui,')
  })

  it('tetap menghasilkan PDF saat belum ada peserta', async () => {
    const { pages } = await exportPdf([])

    expect(pages.flat()).toContain('Belum ada siswa yang mengerjakan ujian ini.')
    expect(pages.flat()).toContain('Peserta: 0 · Selesai: 0')
  })

  it('memfinalisasi attempt kedaluwarsa sebelum membaca nilai', async () => {
    vi.mocked(prisma.assessmentAttempt.findMany).mockResolvedValue([{ id: 'att-basi' }] as never)

    await exportPdf([attempt({ name: 'Budi' })])

    expect(loadAttemptEnforceExpiry).toHaveBeenCalledWith('att-basi')
    expect(vi.mocked(loadAttemptEnforceExpiry).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(prisma.assessment.findUnique).mock.invocationCallOrder[0]
    )
  })

  it('bisa dibatasi ke satu kelas lewat kelasId, sama seperti ekspor Excel', async () => {
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue(assessment([]) as never)
    const { req, res } = makeReqRes({ id: 'a1', kelasId: 'k1' })
    await exportHandler(req, res)

    const args = vi.mocked(prisma.assessment.findUnique).mock.calls[0][0]
    expect(JSON.stringify(args)).toContain('"where":{"user":{"kelasId":"k1"}}')
  })

  it('mengembalikan 500 dengan pesan error jika database gagal', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(prisma.assessment.findUnique).mockRejectedValue(new Error('db mati'))
    const { req, res } = makeReqRes({ id: 'a1' })

    await exportHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(500)
    expect(res.json).toHaveBeenCalledWith({ error: 'Terjadi kesalahan server' })
  })
})
