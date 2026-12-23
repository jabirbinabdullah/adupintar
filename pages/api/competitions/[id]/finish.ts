import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { canManageCompetition } from '@/lib/competitionAccess'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })
  if (!(await canManageCompetition(session.user, id))) {
    return res.status(403).json({ error: 'Akses ditolak' })
  }

  const competition = await prisma.competition.findUnique({ where: { id } })
  if (!competition) return res.status(404).json({ error: 'Kompetisi tidak ditemukan' })
  if (competition.status !== 'IN_PROGRESS') {
    return res
      .status(400)
      .json({ error: 'Hanya kompetisi yang sedang berlangsung yang dapat diselesaikan' })
  }

  try {
    await prisma.competition.update({ where: { id }, data: { status: 'FINISHED' } })
    res.status(200).json({ data: { message: 'Kompetisi berhasil diselesaikan' } })
  } catch (error) {
    console.error('Finish competition error:', error)
    res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
