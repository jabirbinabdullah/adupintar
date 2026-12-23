import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as XLSX from 'xlsx'

vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  default: {
    team: { findFirst: vi.fn(), findUnique: vi.fn() },
    competition: { findUnique: vi.fn(), findMany: vi.fn() },
    questionAnswer: { findMany: vi.fn() },
    question: { findMany: vi.fn() },
    userDemographics: { findMany: vi.fn() },
    demographicsSnapshot: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({ tables: [] }),
    },
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import teamExportHandler from '@/pages/api/competitions/[id]/export'
import adminExportHandler from '@/pages/api/admin/competitions/[id]/export'
import recapHandler from '@/pages/api/teams/competitions/export'
import { resolveChampion } from '@/lib/competitionExport'
import { ADMIN, LEADER, makeReq, makeRes, type MockRes } from '../helpers/apiMock'

const PAID = { plan: 'ORGANIZER', status: 'ACTIVE', periodEnd: new Date(Date.now() + 86_400_000) }
const user = (id: string, name: string) => ({ id, name, email: `${id}@rahasia.test` })

const COMPETITION = {
  id: 'c1',
  name: 'Cerdas Cermat',
  type: 'QUIZ',
  format: 'SINGLE_ELIMINATION',
  status: 'FINISHED',
  createdAt: new Date('2026-12-02T08:00:00Z'),
  updatedAt: new Date('2026-12-02T10:00:00Z'),
  organizerTeam: null,
  registrations: [
    { user: user('u1', 'Budi'), team: null, createdAt: new Date() },
    { user: user('u2', 'Ani'), team: null, createdAt: new Date() },
  ],
  matches: [],
  standings: [],
}

const readSheets = (res: MockRes) => {
  const wb = XLSX.read(vi.mocked(res.send).mock.calls[0][0] as Buffer, { type: 'buffer' })
  const rows = (name: string) => XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1 })
  return { names: wb.SheetNames, rows, all: JSON.stringify(wb.SheetNames.map(rows)) }
}

const exportAsTeam = async (subscription: object | null) => {
  vi.mocked(prisma.team.findFirst).mockResolvedValue({ subscription } as never)
  const res = makeRes()
  await teamExportHandler(makeReq('GET', { query: { id: 'c1' } }), res)
  return readSheets(res)
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getServerSession).mockResolvedValue(LEADER)
  vi.mocked(prisma.competition.findUnique).mockResolvedValue(COMPETITION as never)
  vi.mocked(prisma.questionAnswer.findMany).mockResolvedValue([
    { userId: 'u1', questionId: 'q1', isCorrect: true, timeSpent: 4 },
    { userId: 'u1', questionId: 'q2', isCorrect: false, timeSpent: 9 },
    { userId: 'u2', questionId: 'q1', isCorrect: true, timeSpent: null },
  ] as never)
  vi.mocked(prisma.question.findMany).mockResolvedValue([
    { id: 'q1', content: 'Soal mudah', difficulty: 'EASY', category: { name: 'IPA' } },
    { id: 'q2', content: 'Soal sulit', difficulty: 'HARD', category: { name: 'IPA' } },
  ] as never)
  vi.mocked(prisma.userDemographics.findMany).mockResolvedValue([])
})

describe('Export kompetisi untuk ketua tim', () => {
  it('tier gratis hanya mendapat sheet dasar dan tidak membaca log jawaban', async () => {
    const sheets = await exportAsTeam(null)
    expect(sheets.names).toEqual(['Info Kompetisi', 'Peserta', 'Hasil Match'])
    expect(prisma.questionAnswer.findMany).not.toHaveBeenCalled()
    expect(prisma.userDemographics.findMany).not.toHaveBeenCalled()
  })

  it('langganan aktif menambah performa, analisis soal, dan profil peserta', async () => {
    const sheets = await exportAsTeam(PAID)
    expect(sheets.names.slice(3)).toEqual(['Performa Peserta', 'Analisis Soal', 'Profil Peserta'])
    // Benar sama-sama 1, Ani di atas karena akurasinya 100%
    expect(sheets.rows('Performa Peserta').slice(1)).toEqual([
      [1, 'Ani', '-', 1, 1, 0, 100, '-'],
      [2, 'Budi', '-', 2, 1, 1, 50, 6.5],
    ])
    expect(sheets.rows('Analisis Soal').slice(1)).toEqual([
      [1, 'Soal sulit', 'IPA', 'HARD', 1, 0, 9],
      [2, 'Soal mudah', 'IPA', 'EASY', 2, 100, 4],
    ])
  })

  it('email peserta tidak pernah ada di file ketua tim, tetapi ada di file admin', async () => {
    expect((await exportAsTeam(PAID)).all).not.toContain('rahasia.test')

    vi.mocked(getServerSession).mockResolvedValue(ADMIN)
    const res = makeRes()
    await adminExportHandler(makeReq('GET', { query: { id: 'c1' } }), res)
    const admin = readSheets(res)
    expect(admin.all).toContain('u1@rahasia.test')
    expect(admin.names).toContain('Profil Peserta')
  })

  it('profil peserta ditahan selama pendaftaran masih buka', async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue({
      ...COMPETITION,
      status: 'PENDING',
    } as never)
    const sheets = await exportAsTeam(PAID)
    expect(sheets.rows('Profil Peserta')).toEqual([['Tersedia setelah kompetisi dimulai.']])
    expect(prisma.userDemographics.findMany).not.toHaveBeenCalled()
  })
})

describe('Rekap semua kompetisi tim', () => {
  const recap = async (subscription: object | null) => {
    vi.mocked(prisma.team.findUnique).mockResolvedValue({
      id: 't1',
      name: 'Tim A',
      subscription,
    } as never)
    const res = makeRes()
    await recapHandler(makeReq('GET'), res)
    return res
  }

  it('ditolak untuk tier gratis', async () => {
    expect((await recap(null))._status).toBe(403)
    expect(prisma.competition.findMany).not.toHaveBeenCalled()
  })

  it('memuat kompetisi milik tim itu saja, lengkap dengan juara', async () => {
    vi.mocked(prisma.competition.findMany).mockResolvedValue([
      {
        ...COMPETITION,
        sponsorName: null,
        matches: [{ round: 1, winner: { user: { name: 'Budi' }, team: null } }],
        _count: { registrations: 2, matches: 1 },
      },
    ] as never)
    const sheets = readSheets(await recap(PAID))
    expect(sheets.rows('Rekap Kompetisi')[1]).toContain('Budi')
    expect(vi.mocked(prisma.competition.findMany).mock.calls[0][0]?.where).toEqual({
      organizerTeamId: 't1',
    })
  })
})

describe('resolveChampion', () => {
  const p = (name: string) => ({ user: { name }, team: null })
  const base = { status: 'FINISHED', format: 'SINGLE_ELIMINATION', matches: [], standings: [] }

  it('sistem gugur: pemenang match final', () => {
    const matches = [
      { round: 1, winner: p('A') },
      { round: 1, winner: p('B') },
      { round: 2, winner: p('B') },
    ]
    expect(resolveChampion({ ...base, matches })).toBe('B')
  })

  it('sistem gugur yang dihentikan sebelum final tidak punya juara', () => {
    const matches = [
      { round: 1, winner: p('A') },
      { round: 1, winner: p('B') },
    ]
    expect(resolveChampion({ ...base, matches })).toBe('-')
  })

  it('round robin: semua pemuncak dengan poin sama disebut', () => {
    const standings = [
      { points: 6, registration: p('A') },
      { points: 3, registration: p('B') },
      { points: 6, registration: p('C') },
    ]
    expect(resolveChampion({ ...base, format: 'ROUND_ROBIN', standings })).toBe('A, C')
  })

  it('belum selesai atau tanpa match: tidak ada juara', () => {
    expect(resolveChampion({ ...base, status: 'IN_PROGRESS' })).toBe('-')
    expect(resolveChampion(base)).toBe('-')
  })
})
