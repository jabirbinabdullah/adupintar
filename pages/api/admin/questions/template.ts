import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import * as XLSX from 'xlsx'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  // Header kolom
  const headers = [
    'content',        // teks soal (wajib)
    'type',           // MULTIPLE_CHOICE | TRUE_FALSE | SHORT_ANSWER
    'option_a',       // pilihan A (untuk MC)
    'option_b',       // pilihan B (untuk MC)
    'option_c',       // pilihan C (untuk MC, opsional)
    'option_d',       // pilihan D (untuk MC, opsional)
    'correct_answer', // A/B/C/D untuk MC · Benar/Salah untuk T/F · teks untuk SA
    'explanation',    // penjelasan jawaban (opsional)
    'difficulty',     // EASY | MEDIUM | HARD
    'points',         // angka 1-10
    'category',       // nama kategori persis (case-insensitive)
    'tags',           // tag dipisah koma (opsional)
  ]

  const exampleRows = [
    {
      content: 'Siapakah presiden pertama Indonesia?',
      type: 'MULTIPLE_CHOICE',
      option_a: 'Soekarno',
      option_b: 'Soeharto',
      option_c: 'Habibie',
      option_d: 'Megawati',
      correct_answer: 'A',
      explanation: 'Ir. Soekarno adalah presiden pertama RI sejak 1945.',
      difficulty: 'EASY',
      points: 1,
      category: 'Sejarah',
      tags: 'indonesia,presiden',
    },
    {
      content: 'Indonesia merupakan negara kepulauan terbesar di dunia.',
      type: 'TRUE_FALSE',
      option_a: '',
      option_b: '',
      option_c: '',
      option_d: '',
      correct_answer: 'Benar',
      explanation: 'Indonesia memiliki lebih dari 17.000 pulau.',
      difficulty: 'EASY',
      points: 1,
      category: 'Geografi',
      tags: 'indonesia,pulau',
    },
    {
      content: 'Ibu kota negara Jepang adalah ...',
      type: 'SHORT_ANSWER',
      option_a: '',
      option_b: '',
      option_c: '',
      option_d: '',
      correct_answer: 'Tokyo',
      explanation: '',
      difficulty: 'MEDIUM',
      points: 2,
      category: 'Geografi',
      tags: 'jepang,ibu kota',
    },
  ]

  const ws = XLSX.utils.json_to_sheet(exampleRows, { header: headers })

  // Lebar kolom
  ws['!cols'] = [
    { wch: 60 }, { wch: 18 }, { wch: 25 }, { wch: 25 }, { wch: 25 }, { wch: 25 },
    { wch: 18 }, { wch: 40 }, { wch: 10 }, { wch: 8 }, { wch: 20 }, { wch: 25 },
  ]

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Soal')

  // Sheet petunjuk
  const petunjukData = [
    ['PETUNJUK PENGISIAN TEMPLATE IMPOR SOAL'],
    [''],
    ['Kolom', 'Keterangan', 'Wajib?'],
    ['content', 'Teks soal (maks 1000 karakter)', 'YA'],
    ['type', 'MULTIPLE_CHOICE / TRUE_FALSE / SHORT_ANSWER', 'YA'],
    ['option_a', 'Pilihan A (hanya untuk MULTIPLE_CHOICE)', 'Jika MC'],
    ['option_b', 'Pilihan B (hanya untuk MULTIPLE_CHOICE)', 'Jika MC'],
    ['option_c', 'Pilihan C (opsional)', 'Tidak'],
    ['option_d', 'Pilihan D (opsional)', 'Tidak'],
    ['correct_answer', 'MC: A/B/C/D · TRUE_FALSE: Benar/Salah · SHORT_ANSWER: teks jawaban', 'YA'],
    ['explanation', 'Penjelasan jawaban (opsional)', 'Tidak'],
    ['difficulty', 'EASY / MEDIUM / HARD', 'YA'],
    ['points', 'Poin soal (1-10)', 'YA'],
    ['category', 'Nama kategori (harus sudah ada di sistem)', 'YA'],
    ['tags', 'Tag dipisah koma, contoh: matematika,aljabar', 'Tidak'],
    [''],
    ['CATATAN:'],
    ['- Hapus baris contoh sebelum mengimpor'],
    ['- Nama kategori harus tepat (case-insensitive), kategori yang tidak ada akan dilewati'],
    ['- Baris yang gagal validasi akan dilaporkan (baris lain tetap diproses)'],
  ]
  const wsPetunjuk = XLSX.utils.aoa_to_sheet(petunjukData)
  wsPetunjuk['!cols'] = [{ wch: 20 }, { wch: 70 }, { wch: 10 }]
  XLSX.utils.book_append_sheet(wb, wsPetunjuk, 'Petunjuk')

  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  res.setHeader('Content-Disposition', 'attachment; filename="template-impor-soal.xlsx"')
  res.send(buffer)
}
