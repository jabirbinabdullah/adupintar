import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { buildCompetitionWorkbook, sendWorkbook } from '@/lib/competitionExport'
import { isOrganizerActive } from '@/lib/subscription'

// Export untuk ketua tim penyelenggara. Tier gratis mendapat sheet dasar;
// langganan Organizer aktif mendapat sheet lanjutan. Email peserta tidak disertakan.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  try {
    const team = await prisma.team.findFirst({
      where: { leaderId: session.user.id, organizedCompetitions: { some: { id } } },
      select: { subscription: true },
    })
    if (!team) return res.status(403).json({ error: 'Akses ditolak' })

    const result = await buildCompetitionWorkbook(id, {
      includeEmails: false,
      includeAdvanced: isOrganizerActive(team.subscription),
    })
    if (!result) return res.status(404).json({ error: 'Kompetisi tidak ditemukan' })
    return sendWorkbook(res, result.workbook, result.name)
  } catch (error) {
    console.error('Export kompetisi tim error:', error)
    return res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
