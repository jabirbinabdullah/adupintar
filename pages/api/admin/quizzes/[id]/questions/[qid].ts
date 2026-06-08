import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'DELETE') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id, qid } = req.query
  if (typeof id !== 'string' || typeof qid !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  const qq = await prisma.quizQuestion.findFirst({ where: { id: qid, quizId: id } })
  if (!qq) return res.status(404).json({ error: 'Soal tidak ditemukan dalam paket ini' })

  await prisma.quizQuestion.delete({ where: { id: qid } })

  // Re-urut soal yang tersisa
  const remaining = await prisma.quizQuestion.findMany({
    where: { quizId: id }, orderBy: { order: 'asc' },
  })
  await prisma.$transaction(
    remaining.map((q, idx) => prisma.quizQuestion.update({ where: { id: q.id }, data: { order: idx + 1 } }))
  )

  return res.status(200).json({ data: { message: 'Soal dihapus dari paket' } })
}
