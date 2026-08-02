import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const assessment = await prisma.assessment.findUnique({ where: { id } })
  if (!assessment) return res.status(404).json({ error: 'Ujian tidak ditemukan' })
  if (assessment.status !== 'PUBLISHED') {
    return res.status(400).json({ error: 'Hanya ujian berstatus Terbit yang bisa ditutup' })
  }

  const updated = await prisma.assessment.update({ where: { id }, data: { status: 'CLOSED' } })
  return res.status(200).json({ data: updated })
}
