import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { pendingGradingWhere } from '@/lib/assessment'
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

const STATUS_LABEL: Record<string, string> = {
  IN_PROGRESS: 'Sedang Mengerjakan',
  SUBMITTED: 'Sudah Disubmit',
  AUTO_SUBMITTED: 'Waktu Habis',
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id, kelasId } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  try {
    const assessment = await prisma.assessment.findUnique({
      where: { id },
      include: {
        _count: { select: { questions: true } },
        attempts: {
          where: { user: typeof kelasId === 'string' ? { kelasId } : undefined },
          orderBy: { startedAt: 'asc' },
          include: {
            user: {
              select: {
                name: true,
                email: true,
                kelas: { select: { name: true, nickname: true } },
              },
            },
            _count: {
              select: {
                cheatEvents: true,
                answers: { where: pendingGradingWhere() },
              },
            },
          },
        },
      },
    })

    if (!assessment) return res.status(404).json({ error: 'Ujian tidak ditemukan' })

    const wb = XLSX.utils.book_new()

    // ── Sheet 1: Info Ujian ────────────────────────────────────────────────────
    const infoRows = [
      ['Judul', assessment.title],
      ['Tipe', assessment.type],
      ['Status', assessment.status],
      ['Jendela Mulai', fmt(assessment.windowStart)],
      ['Jendela Selesai', fmt(assessment.windowEnd)],
      ['Durasi (menit)', assessment.durationMinutes],
      ['Jumlah Soal', assessment._count.questions],
      ['Jumlah Attempt', assessment.attempts.length],
    ]
    const wsInfo = XLSX.utils.aoa_to_sheet(infoRows)
    wsInfo['!cols'] = [{ wch: 20 }, { wch: 40 }]
    XLSX.utils.book_append_sheet(wb, wsInfo, 'Info Ujian')

    // ── Sheet 2: Rekap Nilai ───────────────────────────────────────────────────
    const rekapHeader = [
      'Nama',
      'Email',
      'Kelas',
      'Status',
      'Skor',
      'Penilaian',
      'Mulai',
      'Submit',
      'Jumlah Event Anti-Cheat',
    ]
    const rekapRows = assessment.attempts.map((a) => [
      a.user.name,
      a.user.email,
      a.user.kelas?.nickname ?? a.user.kelas?.name ?? '-',
      STATUS_LABEL[a.status] ?? a.status,
      a.score ?? '-',
      a.status === 'IN_PROGRESS'
        ? '-'
        : a._count.answers > 0
          ? `Menunggu (${a._count.answers} isian)`
          : 'Lengkap',
      fmt(a.startedAt),
      fmt(a.submittedAt),
      a._count.cheatEvents,
    ])
    const wsRekap = XLSX.utils.aoa_to_sheet([rekapHeader, ...rekapRows])
    wsRekap['!cols'] = [
      { wch: 25 },
      { wch: 25 },
      { wch: 18 },
      { wch: 18 },
      { wch: 8 },
      { wch: 18 },
      { wch: 20 },
      { wch: 20 },
      { wch: 10 },
    ]
    XLSX.utils.book_append_sheet(wb, wsRekap, 'Rekap Nilai')

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
    const safeName = assessment.title.replace(/[^a-z0-9]/gi, '_').slice(0, 40)
    const filename = `ujian_${safeName}_${Date.now()}.xlsx`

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
