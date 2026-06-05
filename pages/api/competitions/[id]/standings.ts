import type { NextApiRequest, NextApiResponse } from 'next'
import prisma from '@/lib/prisma'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const competitionId = String(req.query.id)

  try {
    const standings = await prisma.leagueStanding.findMany({
      where: { competitionId },
      orderBy: { points: 'desc' },
      include: { registration: { include: { user: true, team: true } } },
    })
    return res.status(200).json({ data: standings })
  } catch (error) {
    console.error('Standings error:', error)
    return res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
