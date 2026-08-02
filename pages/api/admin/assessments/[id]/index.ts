import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { updateAssessmentSchema } from '@/lib/schemas'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method === 'GET') {
    const assessment = await prisma.assessment.findUnique({
      where: { id },
      include: {
        questions: {
          orderBy: { order: 'asc' },
          include: { question: { include: { category: true } } },
        },
        targets: { include: { kelas: { select: { id: true, name: true, nickname: true } } } },
        _count: { select: { attempts: true } },
      },
    })
    if (!assessment) return res.status(404).json({ error: 'Ujian tidak ditemukan' })
    return res.status(200).json({ data: assessment })
  }

  if (req.method === 'PATCH') {
    const parsed = updateAssessmentSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

    const existing = await prisma.assessment.findUnique({ where: { id } })
    if (!existing) return res.status(404).json({ error: 'Ujian tidak ditemukan' })

    const windowStart = parsed.data.windowStart ?? existing.windowStart
    const windowEnd = parsed.data.windowEnd ?? existing.windowEnd
    if (windowStart >= windowEnd) {
      return res
        .status(400)
        .json({ error: 'Waktu mulai jendela ujian harus sebelum waktu selesai' })
    }

    const assessment = await prisma.assessment.update({ where: { id }, data: parsed.data })
    return res.status(200).json({ data: assessment })
  }

  if (req.method === 'DELETE') {
    const existing = await prisma.assessment.findUnique({
      where: { id },
      include: { _count: { select: { attempts: true } } },
    })
    if (!existing) return res.status(404).json({ error: 'Ujian tidak ditemukan' })
    if (existing.status !== 'DRAFT') {
      return res.status(400).json({ error: 'Hanya ujian berstatus Draf yang bisa dihapus' })
    }
    if (existing._count.attempts > 0) {
      return res.status(400).json({ error: 'Ujian ini sudah punya siswa yang mengerjakan' })
    }
    await prisma.assessment.delete({ where: { id } })
    return res.status(200).json({ data: { message: 'Ujian berhasil dihapus' } })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
