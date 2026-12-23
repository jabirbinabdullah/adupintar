import * as XLSX from 'xlsx'
import type { NextApiResponse } from 'next'
import type { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import {
  getCompetitionDemographics,
  MIN_GROUP_SIZE,
  NO_GROUP_LABEL,
  type AggregateTable,
} from '@/lib/demographics'
import {
  participantName,
  publicMatchInclude,
  publicParticipantInclude,
} from '@/lib/publicParticipant'
import { organizerTeamSelect, resolveBranding } from '@/lib/subscription'

type Cell = string | number
type Rows = Cell[][]

const fmt = (d: Date | null | undefined) =>
  d
    ? d.toLocaleString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Jakarta',
      })
    : '-'

function addSheet(wb: XLSX.WorkBook, name: string, rows: Rows, widths: number[]) {
  const ws = XLSX.utils.aoa_to_sheet(rows)
  ws['!cols'] = widths.map((wch) => ({ wch }))
  XLSX.utils.book_append_sheet(wb, ws, name)
}

export function sendWorkbook(res: NextApiResponse, wb: XLSX.WorkBook, name: string) {
  const buffer: Buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
  const safeName = name.replace(/[^a-z0-9]/gi, '_').slice(0, 50)
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}_${Date.now()}.xlsx"`)
  res.setHeader('Content-Length', buffer.length)
  return res.status(200).send(buffer)
}

// ─── Statistik jawaban (fungsi murni) ─────────────────────────────────────────

export type AnswerLog = {
  userId: string
  questionId: string
  isCorrect: boolean
  timeSpent: number | null
}
export type AnswerStat = {
  answered: number
  correct: number
  accuracy: number // persen, dibulatkan
  avgTime: number | null // detik, 1 desimal; null kalau tidak ada data waktu
}

export function summarizeAnswers(
  logs: AnswerLog[],
  key: 'userId' | 'questionId'
): Map<string, AnswerStat> {
  const acc = new Map<string, { n: number; correct: number; time: number; timed: number }>()
  for (const log of logs) {
    const s = acc.get(log[key]) ?? { n: 0, correct: 0, time: 0, timed: 0 }
    s.n++
    if (log.isCorrect) s.correct++
    if (log.timeSpent !== null) {
      s.time += log.timeSpent
      s.timed++
    }
    acc.set(log[key], s)
  }
  return new Map(
    [...acc].map(([id, s]) => [
      id,
      {
        answered: s.n,
        correct: s.correct,
        accuracy: Math.round((s.correct / s.n) * 100),
        avgTime: s.timed > 0 ? Math.round((s.time / s.timed) * 10) / 10 : null,
      },
    ])
  )
}

// ─── Juara ────────────────────────────────────────────────────────────────────

const championInclude = {
  matches: {
    select: { round: true, winner: { include: publicParticipantInclude } },
  },
  standings: { include: { registration: { include: publicParticipantInclude } } },
} satisfies Prisma.CompetitionInclude

type ChampionSource = {
  status: string
  format: string
  matches: { round: number; winner: Parameters<typeof participantName>[0] }[]
  standings: { points: number; registration: Parameters<typeof participantName>[0] }[]
}

export function resolveChampion(c: ChampionSource): string {
  if (c.status !== 'FINISHED') return '-'
  if (c.format === 'ROUND_ROBIN') {
    const top = Math.max(...c.standings.map((s) => s.points))
    const leaders = c.standings.filter((s) => s.points === top && top > 0)
    return leaders.map((s) => participantName(s.registration)).join(', ') || '-'
  }
  // Sistem gugur: juara hanya pasti kalau babak terakhir tinggal satu match.
  const lastRound = Math.max(...c.matches.map((m) => m.round))
  const finals = c.matches.filter((m) => m.round === lastRound)
  return finals.length === 1 ? participantName(finals[0].winner, '-') : '-'
}

// ─── Export satu kompetisi ────────────────────────────────────────────────────

type ExportOptions = {
  // Email peserta hanya untuk admin platform — ketua tim tidak perlu data kontak
  // orang yang mendaftar ke kompetisinya.
  includeEmails: boolean
  // Sheet tier berbayar: Performa Peserta, Analisis Soal, Profil Peserta.
  includeAdvanced: boolean
}

export async function buildCompetitionWorkbook(competitionId: string, options: ExportOptions) {
  const competition = await prisma.competition.findUnique({
    where: { id: competitionId },
    include: {
      quiz: { select: { name: true } },
      organizerTeam: { select: organizerTeamSelect },
      registrations: {
        include: {
          user: { select: { id: true, name: true, email: true } },
          team: {
            select: {
              name: true,
              leader: { select: { name: true } },
              members: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      },
      matches: {
        include: publicMatchInclude,
        orderBy: [{ round: 'asc' }, { createdAt: 'asc' }],
      },
      standings: {
        include: { registration: { include: publicParticipantInclude } },
        orderBy: { points: 'desc' },
      },
    },
  })
  if (!competition) return null

  const branding = resolveBranding(competition)
  const organizer = branding?.name ?? competition.organizerTeam?.name
  const wb = XLSX.utils.book_new()

  addSheet(
    wb,
    'Info Kompetisi',
    [
      ['Nama Kompetisi', competition.name],
      ['Deskripsi', competition.description ?? '-'],
      ...(organizer ? [['Penyelenggara', organizer]] : []),
      ...(branding?.sponsor ? [['Sponsor Utama', branding.sponsor.name]] : []),
      ['Tipe', competition.type],
      ['Format', competition.format],
      ['Status', competition.status],
      ['Paket Kuis', competition.quiz?.name ?? '-'],
      ['Dibuat', fmt(competition.createdAt)],
      ['Diperbarui', fmt(competition.updatedAt)],
      [],
      ['Total Peserta', competition.registrations.length],
      ['Total Match', competition.matches.length],
      ['Match Selesai', competition.matches.filter((m) => m.status === 'FINISHED').length],
    ],
    [20, 40]
  )

  const isTeam = competition.type === 'TEAM'
  addSheet(
    wb,
    'Peserta',
    [
      isTeam
        ? ['No', 'Nama Tim', 'Ketua', 'Jumlah Anggota', 'Tanggal Daftar']
        : ['No', 'Nama', ...(options.includeEmails ? ['Email'] : []), 'Tanggal Daftar'],
      ...competition.registrations.map((r, i): Cell[] =>
        isTeam && r.team
          ? [i + 1, r.team.name, r.team.leader.name, r.team.members.length, fmt(r.createdAt)]
          : [
              i + 1,
              r.user?.name ?? '-',
              ...(options.includeEmails ? [r.user?.email ?? '-'] : []),
              fmt(r.createdAt),
            ]
      ),
    ],
    [5, 25, 25, 15, 25]
  )

  addSheet(
    wb,
    'Hasil Match',
    [
      [
        'Babak/Ronde',
        'Peserta 1',
        'Skor 1',
        'Skor 2',
        'Peserta 2',
        'Pemenang',
        'Status',
        'Dijadwalkan',
      ],
      ...competition.matches.map((m) => [
        m.round,
        participantName(m.participant1),
        m.score1 ?? '-',
        m.score2 ?? '-',
        participantName(m.participant2),
        m.winner ? participantName(m.winner) : m.status === 'FINISHED' ? 'Seri' : '-',
        m.status,
        fmt(m.scheduledAt),
      ]),
    ],
    [12, 22, 8, 8, 22, 22, 12, 25]
  )

  if (competition.format === 'ROUND_ROBIN' && competition.standings.length > 0) {
    addSheet(
      wb,
      'Klasemen',
      [
        ['Peringkat', 'Nama', 'Dimainkan', 'Menang', 'Seri', 'Kalah', 'Poin'],
        ...competition.standings.map((s, i) => [
          i + 1,
          participantName(s.registration),
          s.played,
          s.wins,
          s.draws,
          s.losses,
          s.points,
        ]),
      ],
      [10, 25, 12, 8, 8, 8, 8]
    )
  }

  if (options.includeAdvanced) {
    // Orang di balik tiap pendaftaran: peserta perorangan, atau anggota timnya.
    const people = new Map<string, { name: string; team: string }>()
    for (const r of competition.registrations) {
      if (r.user) people.set(r.user.id, { name: r.user.name, team: '-' })
      for (const m of r.team?.members ?? []) people.set(m.id, { name: m.name, team: r.team!.name })
    }
    await addAdvancedSheets(wb, competition.id, competition.status, people)
  }

  return { workbook: wb, name: `kompetisi_${competition.name}` }
}

async function addAdvancedSheets(
  wb: XLSX.WorkBook,
  competitionId: string,
  status: string,
  people: Map<string, { name: string; team: string }>
) {
  const peopleIds = [...people.keys()]
  const logs = await prisma.questionAnswer.findMany({
    where: { competitionId, userId: { in: peopleIds } },
    select: { userId: true, questionId: true, isCorrect: true, timeSpent: true },
  })
  const byUser = summarizeAnswers(logs, 'userId')
  const byQuestion = summarizeAnswers(logs, 'questionId')
  const questions = await prisma.question.findMany({
    where: { id: { in: [...byQuestion.keys()] } },
    select: {
      id: true,
      content: true,
      difficulty: true,
      category: { select: { name: true } },
    },
  })
  const noData: Rows = [['Belum ada jawaban kuis live yang tercatat untuk kompetisi ini.']]

  const performa = [...people]
    .map(([id, p]) => ({ ...p, stat: byUser.get(id) }))
    .sort(
      (a, b) =>
        (b.stat?.correct ?? -1) - (a.stat?.correct ?? -1) ||
        (b.stat?.accuracy ?? -1) - (a.stat?.accuracy ?? -1) ||
        a.name.localeCompare(b.name)
    )
  addSheet(
    wb,
    'Performa Peserta',
    logs.length === 0
      ? noData
      : [
          [
            'No',
            'Nama',
            'Tim',
            'Dijawab',
            'Benar',
            'Salah',
            'Akurasi (%)',
            'Rata-rata Waktu (detik)',
          ],
          ...performa.map(({ name, team, stat }, i): Cell[] => [
            i + 1,
            name,
            team,
            stat?.answered ?? 0,
            stat?.correct ?? 0,
            stat ? stat.answered - stat.correct : 0,
            stat?.accuracy ?? '-',
            stat?.avgTime ?? '-',
          ]),
        ],
    [5, 25, 22, 10, 10, 10, 12, 24]
  )

  addSheet(
    wb,
    'Analisis Soal',
    logs.length === 0
      ? noData
      : [
          [
            'No',
            'Soal',
            'Kategori',
            'Kesulitan',
            'Dijawab',
            'Benar (%)',
            'Rata-rata Waktu (detik)',
          ],
          ...questions
            .map((q) => ({ q, stat: byQuestion.get(q.id)! }))
            .sort((a, b) => a.stat.accuracy - b.stat.accuracy)
            .map(({ q, stat }, i): Cell[] => [
              i + 1,
              q.content,
              q.category.name,
              q.difficulty,
              stat.answered,
              stat.accuracy,
              stat.avgTime ?? '-',
            ]),
        ],
    [5, 60, 20, 12, 10, 12, 24]
  )

  // Ditahan selama pendaftaran masih buka: membandingkan dua export sebelum &
  // sesudah satu orang mendaftar akan membuka data orang itu.
  addSheet(
    wb,
    'Profil Peserta',
    status === 'PENDING'
      ? [['Tersedia setelah kompetisi dimulai.']]
      : profileRows(await getCompetitionDemographics(competitionId, peopleIds)),
    [45, 12]
  )
}

const profileRows = (tables: AggregateTable[]): Rows => [
  ['Ringkasan anonim dari data yang diisi sukarela oleh peserta, dihitung sekali.'],
  [`Jumlah adalah perkiraan. Kelompok di bawah ${MIN_GROUP_SIZE} orang tidak ditampilkan.`],
  ...tables.flatMap((t): Rows => [
    [],
    [t.title, 'Perkiraan Jumlah'],
    ...(t.rows.length > 0 ? t.rows : [[NO_GROUP_LABEL]]),
  ]),
]

// ─── Rekap semua kompetisi tim ────────────────────────────────────────────────

export async function buildTeamRecapWorkbook(team: { id: string; name: string }) {
  const competitions = await prisma.competition.findMany({
    where: { organizerTeamId: team.id },
    include: { ...championInclude, _count: { select: { registrations: true, matches: true } } },
    orderBy: { createdAt: 'desc' },
  })

  const wb = XLSX.utils.book_new()
  addSheet(
    wb,
    'Rekap Kompetisi',
    [
      [
        'No',
        'Kompetisi',
        'Tipe',
        'Format',
        'Status',
        'Dibuat',
        'Peserta',
        'Match',
        'Juara',
        'Sponsor',
      ],
      ...competitions.map((c, i) => [
        i + 1,
        c.name,
        c.type,
        c.format,
        c.status,
        fmt(c.createdAt),
        c._count.registrations,
        c._count.matches,
        resolveChampion(c),
        c.sponsorName ?? '-',
      ]),
    ],
    [5, 35, 12, 20, 14, 28, 10, 10, 28, 22]
  )
  return { workbook: wb, name: `rekap_${team.name}` }
}
