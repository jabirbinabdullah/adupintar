import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { buildTeamRecapWorkbook, sendWorkbook } from '@/lib/competitionExport'
import { isOrganizerActive } from '@/lib/subscription'

// GET — rekap seluruh kompetisi tim dalam satu file (khusus langganan Organizer)
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  try {
    const team = await prisma.team.findUnique({
      where: { leaderId: session.user.id },
      select: { id: true, name: true, subscription: true },
    })
    if (!team) return res.status(403).json({ error: 'Hanya ketua tim yang dapat mengunduh rekap' })
    if (!isOrganizerActive(team.subscription)) {
      return res
        .status(403)
        .json({ error: 'Rekap kompetisi khusus tim dengan langganan Organizer' })
    }

    const result = await buildTeamRecapWorkbook(team)
    return sendWorkbook(res, result.workbook, result.name)
  } catch (error) {
    console.error('Export rekap tim error:', error)
    return res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
