import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { canManageCompetition } from '@/lib/competitionAccess'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'DELETE') {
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
  if (competition.status !== 'PENDING') {
    return res.status(400).json({ error: 'Hanya kompetisi berstatus PENDING yang dapat dihapus' })
  }

  try {
    // Hapus relasi dulu (registrations, invitations, chatMessages)
    await prisma.$transaction([
      prisma.invitation.deleteMany({ where: { competitionId: id } }),
      prisma.chatMessage.deleteMany({ where: { competitionId: id } }),
      prisma.registration.deleteMany({ where: { competitionId: id } }),
      prisma.competition.delete({ where: { id } }),
    ])
    res.status(200).json({ data: { message: 'Kompetisi berhasil dihapus' } })
  } catch (error) {
    console.error('Delete competition error:', error)
    res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
