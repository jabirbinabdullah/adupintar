import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { kelasId: true },
  })
  if (!user?.kelasId) return res.status(200).json({ data: [] })

  const assessments = await prisma.assessment.findMany({
    where: {
      status: 'PUBLISHED',
      targets: { some: { kelasId: user.kelasId } },
    },
    orderBy: { windowStart: 'asc' },
    select: {
      id: true,
      title: true,
      type: true,
      windowStart: true,
      windowEnd: true,
      durationMinutes: true,
      attempts: {
        where: { userId: session.user.id },
        select: { id: true, status: true, score: true },
      },
    },
  })

  const data = assessments.map((a) => {
    const { attempts, ...rest } = a
    return { ...rest, myAttempt: attempts[0] ?? null }
  })

  return res.status(200).json({ data })
}
