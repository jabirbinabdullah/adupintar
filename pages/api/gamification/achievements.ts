import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getAchievementsForUser } from '@/lib/achievements'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const achievements = await getAchievementsForUser(session.user.id)
  return res.status(200).json({ data: achievements })
}
