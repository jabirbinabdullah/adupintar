import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import * as XLSX from 'xlsx'

const fmt = (d: Date | null | undefined) =>
  d
    ? new Date(d).toLocaleString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '-'

const pName = (reg: { user: { name: string } | null; team: { name: string } | null } | null) =>
  reg?.user?.name ?? reg?.team?.name ?? 'TBD'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const competitionId = String(req.query.id)

  try {
    const competition = await prisma.competition.findUnique({
      where: { id: competitionId },
      include: {
        quiz: { select: { name: true } },
        registrations: {
          include: { user: true, team: { include: { members: true } } },
          orderBy: { createdAt: 'asc' },
        },
        matches: {
          include: {
            participant1: { include: { user: true, team: true } },
            participant2: { include: { user: true, team: true } },
            winner: { include: { user: true, team: true } },
          },
          orderBy: [{ round: 'asc' }, { createdAt: 'asc' }],
        },
        standings: {
          include: { registration: { include: { user: true, team: true } } },
          orderBy: { points: 'desc' },
        },
      },
    })

    if (!competition) return res.status(404).json({ error: 'Kompetisi tidak ditemukan' })

    const wb = XLSX.utils.book_new()

    // ── Sheet 1: Info Kompetisi ────────────────────────────────────────────────
    const infoRows = [
      ['Nama Kompetisi', competition.name],
      ['Deskripsi', competition.description ?? '-'],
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
    ]
    const wsInfo = XLSX.utils.aoa_to_sheet(infoRows)
    wsInfo['!cols'] = [{ wch: 20 }, { wch: 40 }]
    XLSX.utils.book_append_sheet(wb, wsInfo, 'Info Kompetisi')

    // ── Sheet 2: Daftar Peserta ────────────────────────────────────────────────
    const pesertaHeader =
      competition.type === 'TEAM'
        ? ['No', 'Nama Tim', 'Ketua', 'Jumlah Anggota', 'Tanggal Daftar']
        : ['No', 'Nama', 'Email', 'Tanggal Daftar']

    const pesertaRows = competition.registrations.map((r, idx) => {
      if (competition.type === 'TEAM' && r.team) {
        return [
          idx + 1,
          r.team.name,
          r.team.members[0]?.name ?? '-',
          r.team.members.length,
          fmt(r.createdAt),
        ]
      }
      return [idx + 1, r.user?.name ?? '-', r.user?.email ?? '-', fmt(r.createdAt)]
    })

    const wsPeserta = XLSX.utils.aoa_to_sheet([pesertaHeader, ...pesertaRows])
    wsPeserta['!cols'] = [{ wch: 5 }, { wch: 25 }, { wch: 25 }, { wch: 15 }, { wch: 20 }]
    XLSX.utils.book_append_sheet(wb, wsPeserta, 'Peserta')

    // ── Sheet 3: Hasil Match ──────────────────────────────────────────────────
    const matchHeader = [
      'Babak/Ronde',
      'Peserta 1',
      'Skor 1',
      'Skor 2',
      'Peserta 2',
      'Pemenang',
      'Status',
      'Dijadwalkan',
    ]
    const matchRows = competition.matches.map((m) => [
      m.round,
      pName(m.participant1),
      m.score1 ?? '-',
      m.score2 ?? '-',
      pName(m.participant2),
      m.winner ? pName(m.winner) : m.status === 'FINISHED' ? 'Seri' : '-',
      m.status,
      fmt((m as typeof m & { scheduledAt?: Date | null }).scheduledAt),
    ])

    const wsMatch = XLSX.utils.aoa_to_sheet([matchHeader, ...matchRows])
    wsMatch['!cols'] = [
      { wch: 12 },
      { wch: 22 },
      { wch: 8 },
      { wch: 8 },
      { wch: 22 },
      { wch: 22 },
      { wch: 12 },
      { wch: 22 },
    ]
    XLSX.utils.book_append_sheet(wb, wsMatch, 'Hasil Match')

    // ── Sheet 4: Klasemen (Round Robin) ───────────────────────────────────────
    if (competition.format === 'ROUND_ROBIN' && competition.standings.length > 0) {
      const standHeader = ['Peringkat', 'Nama', 'Dimainkan', 'Menang', 'Seri', 'Kalah', 'Poin']
      const standRows = competition.standings.map((s, idx) => [
        idx + 1,
        pName(s.registration),
        s.played,
        s.wins,
        s.draws,
        s.losses,
        s.points,
      ])
      const wsStand = XLSX.utils.aoa_to_sheet([standHeader, ...standRows])
      wsStand['!cols'] = [
        { wch: 10 },
        { wch: 25 },
        { wch: 12 },
        { wch: 8 },
        { wch: 8 },
        { wch: 8 },
        { wch: 8 },
      ]
      XLSX.utils.book_append_sheet(wb, wsStand, 'Klasemen')
    }

    // ── Kirim file ─────────────────────────────────────────────────────────────
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
    const safeName = competition.name.replace(/[^a-z0-9]/gi, '_').slice(0, 40)
    const filename = `kompetisi_${safeName}_${Date.now()}.xlsx`

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    )
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.setHeader('Content-Length', buffer.length)
    return res.status(200).send(buffer)
  } catch (error) {
    console.error('Export error:', error)
    return res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
