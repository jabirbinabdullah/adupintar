// Rekap nilai ujian versi ringkas untuk dicetak (arsip / kepala sekolah).
// Data mentah lengkap (email, waktu submit, anti-cheat) tetap ada di ekspor Excel.
import PDFDocument from 'pdfkit'
import type { AssessmentType, AttemptStatus } from '@prisma/client'

export interface RekapPdfRow {
  name: string
  kelas: string | null
  status: AttemptStatus
  score: number | null
  pendingGrading: number // jawaban Isian Singkat yang belum dinilai guru
}

export interface RekapPdfInput {
  title: string
  type: AssessmentType
  windowStart: Date
  windowEnd: Date
  durationMinutes: number
  questionCount: number
  maxScore: number
  rows: RekapPdfRow[]
}

const TYPE_LABEL: Record<AssessmentType, string> = {
  PRETEST: 'Pretest',
  POSTTEST: 'Posttest',
  HARIAN: 'Ujian Harian',
  AKHIR_SEMESTER: 'Ujian Akhir Semester',
}

const STATUS_LABEL: Record<AttemptStatus, string> = {
  IN_PROGRESS: 'Sedang Mengerjakan',
  SUBMITTED: 'Sudah Disubmit',
  AUTO_SUBMITTED: 'Waktu Habis',
}

const MARGIN = 48
const SIGNATURE_HEIGHT = 100
const SIGNATURE_WIDTH = 180

// Server (Vercel) berjalan di UTC — zona waktu harus eksplisit.
const fmt = (d: Date) =>
  d.toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

const collator = new Intl.Collator('id', { numeric: true })

// Per kelas lalu nama; siswa tanpa kelas di urutan terakhir.
function compareRows(a: RekapPdfRow, b: RekapPdfRow): number {
  if (a.kelas !== b.kelas) {
    if (a.kelas === null) return 1
    if (b.kelas === null) return -1
    return collator.compare(a.kelas, b.kelas)
  }
  return collator.compare(a.name, b.name)
}

function summarize(rows: RekapPdfRow[]): string {
  const scores = rows.flatMap((r) =>
    r.status !== 'IN_PROGRESS' && r.score !== null ? [r.score] : []
  )
  const parts = [`Peserta: ${rows.length}`, `Selesai: ${scores.length}`]
  if (scores.length > 0) {
    const average = scores.reduce((sum, s) => sum + s, 0) / scores.length
    parts.push(
      `Rata-rata: ${average.toLocaleString('id-ID', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })}`,
      `Tertinggi: ${Math.max(...scores)}`,
      `Terendah: ${Math.min(...scores)}`
    )
  }
  return parts.join(' · ')
}

function tableRow(row: RekapPdfRow, index: number, maxScore: number): string[] {
  const finished = row.status !== 'IN_PROGRESS'
  let grading = '-'
  if (finished) {
    grading = row.pendingGrading > 0 ? `Menunggu (${row.pendingGrading})` : 'Lengkap'
  }
  return [
    String(index + 1),
    row.name,
    row.kelas ?? '-',
    STATUS_LABEL[row.status],
    finished && row.score !== null ? `${row.score} / ${maxScore}` : '-',
    grading,
  ]
}

function drawSignature(doc: PDFKit.PDFDocument) {
  if (doc.y + SIGNATURE_HEIGHT > doc.page.height - doc.page.margins.bottom) doc.addPage()
  const x = doc.page.width - MARGIN - SIGNATURE_WIDTH
  const options = { width: SIGNATURE_WIDTH, align: 'center' as const }
  doc.font('Helvetica').fontSize(10)
  doc.text('Mengetahui,', x, doc.y + 24, options)
  doc.text('(______________________)', x, doc.y + 48, options)
}

function drawFooters(doc: PDFKit.PDFDocument, printedAt: Date) {
  const { start, count } = doc.bufferedPageRange()
  for (let i = start; i < start + count; i++) {
    doc.switchToPage(i)
    // Margin bawah dinolkan sementara supaya pdfkit tidak membuat halaman baru
    // saat menulis di area footer.
    const { bottom } = doc.page.margins
    doc.page.margins.bottom = 0
    const y = doc.page.height - 32
    const width = doc.page.width - MARGIN * 2
    doc.font('Helvetica').fontSize(8).fillColor('#6b7280')
    doc.text(`Dicetak ${fmt(printedAt)} WIB`, MARGIN, y, { width, lineBreak: false })
    doc.text(`Halaman ${i + 1} dari ${count}`, MARGIN, y, {
      width,
      align: 'right',
      lineBreak: false,
    })
    doc.page.margins.bottom = bottom
  }
}

function drawDocument(doc: PDFKit.PDFDocument, input: RekapPdfInput) {
  const rows = [...input.rows].sort(compareRows)

  doc.font('Helvetica-Bold').fontSize(16).text('REKAP NILAI UJIAN')
  doc.fontSize(12).text(input.title)
  doc.font('Helvetica').fontSize(10).moveDown(0.5)
  doc.text(`Tipe: ${TYPE_LABEL[input.type]}`)
  doc.text(`Jendela: ${fmt(input.windowStart)} – ${fmt(input.windowEnd)} WIB`)
  doc.text(
    `Durasi: ${input.durationMinutes} menit · Jumlah soal: ${input.questionCount} · Skor maksimal: ${input.maxScore}`
  )
  doc.font('Helvetica-Bold').text(summarize(rows))
  doc.font('Helvetica').moveDown()

  if (rows.length === 0) {
    doc.text('Belum ada siswa yang mengerjakan ujian ini.')
  } else {
    doc.fontSize(9).table({
      headerRows: 1, // header diulang di tiap halaman
      columnStyles: [28, '*', 80, 105, 55, 75],
      defaultStyle: { border: 0.5, borderColor: '#d1d5db', padding: 4 },
      rowStyles: (i) =>
        i === 0 ? { backgroundColor: '#f3f4f6', font: { src: 'Helvetica-Bold' } } : {},
      data: [
        ['No', 'Nama', 'Kelas', 'Status', 'Nilai', 'Penilaian'],
        ...rows.map((row, i) => tableRow(row, i, input.maxScore)),
      ],
    })
  }

  if (rows.some((r) => r.status !== 'IN_PROGRESS' && r.pendingGrading > 0)) {
    doc
      .font('Helvetica-Oblique')
      .fontSize(8)
      .moveDown(0.5)
      .text(
        'Nilai peserta bertanda "Menunggu" masih sementara: ada jawaban Isian Singkat yang belum dinilai.',
        MARGIN
      )
  }

  drawSignature(doc)
}

export function buildAssessmentRekapPdf(input: RekapPdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: MARGIN,
      bufferPages: true, // nomor halaman "x dari y" diisi setelah semua halaman jadi
      displayTitle: true,
      info: { Title: `Rekap Nilai - ${input.title}` },
    })
    const chunks: Buffer[] = []
    doc.on('data', (chunk: Buffer) => chunks.push(chunk))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    drawDocument(doc, input)
    drawFooters(doc, new Date())
    doc.end()
  })
}
