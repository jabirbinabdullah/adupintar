import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import * as XLSX from 'xlsx'
import { Prisma } from '@prisma/client'

export const config = { api: { bodyParser: { sizeLimit: '5mb' } } }

type RowResult = { row: number; status: 'ok' | 'error'; message?: string; content?: string }

function parseCorrectAnswer(type: string, raw: string, options: string[]): string | null {
  const v = String(raw).trim()
  if (type === 'MULTIPLE_CHOICE') {
    const idx = ['A', 'B', 'C', 'D'].indexOf(v.toUpperCase())
    if (idx === -1 || idx >= options.length) return null
    return String(idx)
  }
  if (type === 'TRUE_FALSE') {
    const lower = v.toLowerCase()
    if (lower === 'benar' || lower === 'true') return '0'
    if (lower === 'salah' || lower === 'false') return '1'
    return null
  }
  if (type === 'SHORT_ANSWER') {
    return v || null
  }
  return null
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  // Body: { fileBase64: string } — base64 dari file XLSX
  const { fileBase64 } = req.body as { fileBase64?: string }
  if (!fileBase64) return res.status(400).json({ error: 'File tidak ditemukan' })

  let wb: XLSX.WorkBook
  try {
    const buf = Buffer.from(fileBase64, 'base64')
    wb = XLSX.read(buf, { type: 'buffer' })
  } catch {
    return res.status(400).json({ error: 'File tidak dapat dibaca. Pastikan format XLSX.' })
  }

  const sheetName = wb.SheetNames[0]
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName])

  if (rows.length === 0)
    return res.status(400).json({ error: 'File kosong atau tidak ada baris data.' })

  // Muat semua kategori untuk lookup
  const categories = await prisma.category.findMany({ select: { id: true, name: true } })
  const catMap = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]))

  const results: RowResult[] = []
  let inserted = 0

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const rowNum = i + 2 // header di baris 1
    const getStr = (key: string) => String(row[key] ?? '').trim()

    const content = getStr('content')
    const type = getStr('type').toUpperCase()
    const difficulty = getStr('difficulty').toUpperCase()
    const pointsRaw = Number(row['points'])
    const categoryName = getStr('category')
    const explanation = getStr('explanation') || undefined
    const tagsRaw = getStr('tags')
    const tags = tagsRaw
      ? tagsRaw
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : []

    // Validasi dasar
    if (!content) {
      results.push({ row: rowNum, status: 'error', message: 'Kolom content kosong' })
      continue
    }
    if (!['MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER'].includes(type)) {
      results.push({ row: rowNum, status: 'error', message: `Tipe tidak valid: ${type}`, content })
      continue
    }
    if (!['EASY', 'MEDIUM', 'HARD'].includes(difficulty)) {
      results.push({
        row: rowNum,
        status: 'error',
        message: `Difficulty tidak valid: ${difficulty}`,
        content,
      })
      continue
    }
    const points = isNaN(pointsRaw) || pointsRaw < 1 || pointsRaw > 10 ? 1 : pointsRaw

    const catId = catMap.get(categoryName.toLowerCase())
    if (!catId) {
      results.push({
        row: rowNum,
        status: 'error',
        message: `Kategori tidak ditemukan: ${categoryName}`,
        content,
      })
      continue
    }

    // Susun options
    let options: string[] = []
    if (type === 'MULTIPLE_CHOICE') {
      const a = getStr('option_a'),
        b = getStr('option_b'),
        c = getStr('option_c'),
        d = getStr('option_d')
      if (!a || !b) {
        results.push({
          row: rowNum,
          status: 'error',
          message: 'MC butuh minimal option_a dan option_b',
          content,
        })
        continue
      }
      options = [a, b, c, d].filter(Boolean)
    } else if (type === 'TRUE_FALSE') {
      options = ['Benar', 'Salah']
    }

    const correctRaw = getStr('correct_answer')
    const correctAnswer = parseCorrectAnswer(type, correctRaw, options)
    if (correctAnswer === null) {
      results.push({
        row: rowNum,
        status: 'error',
        message: `Jawaban benar tidak valid: ${correctRaw}`,
        content,
      })
      continue
    }

    try {
      await prisma.question.create({
        data: {
          content,
          type: type as 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER',
          options: type === 'SHORT_ANSWER' ? Prisma.JsonNull : options,
          correctAnswer,
          explanation,
          difficulty: difficulty as 'EASY' | 'MEDIUM' | 'HARD',
          points,
          categoryId: catId,
          tags,
          createdById: session.user.id,
        },
      })
      inserted++
      results.push({ row: rowNum, status: 'ok', content })
    } catch {
      results.push({
        row: rowNum,
        status: 'error',
        message: 'Gagal menyimpan ke database',
        content,
      })
    }
  }

  const errors = results.filter((r) => r.status === 'error')

  return res.status(200).json({
    data: {
      total: rows.length,
      inserted,
      failed: errors.length,
      errors,
      message: `${inserted} soal berhasil diimpor, ${errors.length} gagal.`,
    },
  })
}
