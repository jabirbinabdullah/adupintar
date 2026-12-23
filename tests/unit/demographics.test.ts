import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/prisma', () => ({
  default: {
    userDemographics: { findMany: vi.fn() },
    demographicsSnapshot: { findUnique: vi.fn(), upsert: vi.fn() },
  },
}))

import prisma from '@/lib/prisma'
import {
  aggregateDemographics,
  getCompetitionDemographics,
  MIN_GROUP_SIZE,
} from '@/lib/demographics'

type Row = Parameters<typeof aggregateDemographics>[0][number]
const people = (n: number, row: Partial<Row>): Row[] =>
  Array.from({ length: n }, () => ({
    gender: null,
    birthYear: null,
    country: null,
    province: null,
    ...row,
  }))
const noNoise = () => 0

describe('aggregateDemographics', () => {
  it('menampilkan kelompok di atas ambang dan menghilangkan yang kecil tanpa jejak', () => {
    const rows = [
      ...people(MIN_GROUP_SIZE, { gender: 'MALE' }),
      ...people(MIN_GROUP_SIZE - 1, { gender: 'FEMALE' }),
    ]
    const [gender] = aggregateDemographics(rows, 2026, noNoise)
    expect(gender.rows).toEqual([['Laki-laki', MIN_GROUP_SIZE]])
  })

  it('derau diterapkan sebelum ambang, jadi satu orang tidak menentukan kemunculan', () => {
    const at = (n: number, noise: number) =>
      aggregateDemographics(people(n, { gender: 'MALE' }), 2026, () => noise)[0].rows
    expect(at(MIN_GROUP_SIZE - 1, 2)).toEqual([['Laki-laki', MIN_GROUP_SIZE + 1]])
    expect(at(MIN_GROUP_SIZE + 1, -2)).toEqual([])
  })

  it('derau bawaan benar-benar acak dan berpusat di jumlah asli', () => {
    const rows = people(100, { gender: 'MALE' })
    const samples = Array.from(
      { length: 2000 },
      () => aggregateDemographics(rows, 2026)[0].rows[0][1]
    )
    const mean = samples.reduce((a, b) => a + b, 0) / samples.length
    expect(new Set(samples).size).toBeGreaterThan(5)
    expect(Math.abs(mean - 100)).toBeLessThan(0.6) // hampir 10 galat baku
  })

  it('mengelompokkan usia sesuai batas', () => {
    const rows = [2014, 2013, 2008, 1960].flatMap((birthYear) => people(10, { birthYear }))
    const [, age] = aggregateDemographics(rows, 2026, noNoise)
    expect(Object.fromEntries(age.rows)).toEqual({
      'Di bawah 13 tahun': 10,
      '13–15 tahun': 10,
      '16–18 tahun': 10,
      '35 tahun ke atas': 10,
    })
  })
})

describe('getCompetitionDemographics', () => {
  beforeEach(() => vi.clearAllMocks())

  it('export pertama membekukan hasil, tanpa mengambil identitas', async () => {
    vi.mocked(prisma.demographicsSnapshot.findUnique).mockResolvedValue(null)
    vi.mocked(prisma.userDemographics.findMany).mockResolvedValue([])
    const winner = [{ title: 'Gender', rows: [['Laki-laki', 12]] }]
    vi.mocked(prisma.demographicsSnapshot.upsert).mockResolvedValue({ tables: winner } as never)

    // Yang dikembalikan adalah isi DB (bisa milik export lain yang lebih dulu).
    expect(await getCompetitionDemographics('c1', ['u1', 'u1', 'u2'])).toEqual(winner)
    const args = vi.mocked(prisma.userDemographics.findMany).mock.calls[0][0]
    expect(args?.where).toEqual({ userId: { in: ['u1', 'u2'] } })
    expect(args?.select).toEqual({ gender: true, birthYear: true, country: true, province: true })
    expect(vi.mocked(prisma.demographicsSnapshot.upsert).mock.calls[0][0].update).toEqual({})
  })

  it('export berikutnya memakai snapshot, tidak menghitung ulang', async () => {
    const tables = [{ title: 'Gender', rows: [['Perempuan', 14]] }]
    vi.mocked(prisma.demographicsSnapshot.findUnique).mockResolvedValue({ tables } as never)
    expect(await getCompetitionDemographics('c1', ['u1'])).toEqual(tables)
    expect(prisma.userDemographics.findMany).not.toHaveBeenCalled()
    expect(prisma.demographicsSnapshot.upsert).not.toHaveBeenCalled()
  })
})
