import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { loadAttemptEnforceExpiry } from '@/lib/assessment'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id, kelasId } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const assessment = await prisma.assessment.findUnique({ where: { id } })
  if (!assessment) return res.status(404).json({ error: 'Ujian tidak ditemukan' })

  const staleCandidates = await prisma.assessmentAttempt.findMany({
    where: { assessmentId: id, status: 'IN_PROGRESS', expiresAt: { lt: new Date() } },
    select: { id: true },
  })
  // Lazy sweep — finalisasi attempt yang waktunya sudah habis tapi belum
  // tersentuh request lain, supaya rekap tidak menampilkan "sedang mengerjakan"
  // padahal jendela waktunya sudah lewat.
  await Promise.all(staleCandidates.map((a) => loadAttemptEnforceExpiry(a.id)))

  const attempts = await prisma.assessmentAttempt.findMany({
    where: {
      assessmentId: id,
      user: typeof kelasId === 'string' ? { kelasId } : undefined,
    },
    orderBy: { startedAt: 'desc' },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          kelas: { select: { id: true, name: true, nickname: true } },
        },
      },
      _count: { select: { cheatEvents: true } },
    },
  })

  return res.status(200).json({ data: attempts })
}
