import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session || session.user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Hanya admin yang dapat mengakses endpoint ini' })
  }

  const [
    totalUsers,
    totalCompetitions,
    activeCompetitions,
    totalMatches,
    finishedMatches,
    totalRegistrations,
    recentMatches,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.competition.count(),
    prisma.competition.count({ where: { status: 'IN_PROGRESS' } }),
    prisma.match.count(),
    prisma.match.count({ where: { status: 'FINISHED' } }),
    prisma.registration.count(),
    // Match selesai 7 hari terakhir, dikelompokkan per hari
    prisma.match.findMany({
      where: {
        status: 'FINISHED',
        createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
      select: { createdAt: true },
      orderBy: { createdAt: 'asc' },
    }),
  ])

  // Agregasi match per hari (7 hari terakhir)
  const matchPerDay: Record<string, number> = {}
  for (let i = 6; i >= 0; i--) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    const key = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })
    matchPerDay[key] = 0
  }
  for (const m of recentMatches) {
    const key = m.createdAt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })
    if (key in matchPerDay) matchPerDay[key]++
  }
  const matchChart = Object.entries(matchPerDay).map(([hari, jumlah]) => ({ hari, jumlah }))

  return res.status(200).json({
    data: {
      totalUsers,
      totalCompetitions,
      activeCompetitions,
      totalMatches,
      finishedMatches,
      totalRegistrations,
      matchChart,
    },
  })
}
