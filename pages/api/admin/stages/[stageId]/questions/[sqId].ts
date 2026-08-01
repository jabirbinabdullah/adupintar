import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'DELETE') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { stageId, sqId } = req.query
  if (typeof stageId !== 'string' || typeof sqId !== 'string') {
    return res.status(400).json({ error: 'ID tidak valid' })
  }

  const sq = await prisma.stageQuestion.findFirst({ where: { id: sqId, stageId } })
  if (!sq) return res.status(404).json({ error: 'Soal tidak ditemukan dalam tahap ini' })

  await prisma.stageQuestion.delete({ where: { id: sqId } })

  // Re-urut soal yang tersisa
  const remaining = await prisma.stageQuestion.findMany({
    where: { stageId },
    orderBy: { order: 'asc' },
  })
  await prisma.$transaction(
    remaining.map((q, idx) =>
      prisma.stageQuestion.update({ where: { id: q.id }, data: { order: idx + 1 } })
    )
  )

  return res.status(200).json({ data: { message: 'Soal dihapus dari tahap' } })
}
