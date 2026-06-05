import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  // Ambil semua userId yang diikuti
  const following = await prisma.follow.findMany({
    where: { followerId: session.user.id },
    select: { followingId: true },
  })
  const followingIds = following.map((f) => f.followingId)

  if (followingIds.length === 0) {
    return res.status(200).json({ data: [] })
  }

  const activities = await prisma.activityFeed.findMany({
    where: { actorId: { in: followingIds } },
    orderBy: { createdAt: 'desc' },
    take: 30,
    include: {
      actor: { select: { id: true, name: true, avatarUrl: true } },
    },
  })

  return res.status(200).json({ data: activities })
}
