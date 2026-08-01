import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const targetId = String(req.query.userId)
  if (targetId === session.user.id) {
    return res.status(400).json({ error: 'Tidak dapat mengikuti diri sendiri' })
  }

  if (req.method === 'POST') {
    try {
      await prisma.follow.create({
        data: { followerId: session.user.id, followingId: targetId },
      })

      // Rekam aktivitas follow target agar muncul di feed follower
      const target = await prisma.user.findUnique({
        where: { id: targetId },
        select: { name: true },
      })
      if (target) {
        await prisma.activityFeed.create({
          data: {
            actorId: targetId,
            type: 'JOINED_COMPETITION',
            description: `${target.name} baru saja diikuti`,
          },
        })
      }

      return res.status(201).json({ following: true })
    } catch {
      return res.status(409).json({ error: 'Sudah mengikuti user ini' })
    }
  }

  if (req.method === 'DELETE') {
    await prisma.follow.deleteMany({
      where: { followerId: session.user.id, followingId: targetId },
    })
    return res.status(200).json({ following: false })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
