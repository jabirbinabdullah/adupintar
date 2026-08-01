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

  const { role, banned, q } = req.query

  const users = await prisma.user.findMany({
    where: {
      ...(role && role !== 'ALL' ? { role: role as 'USER' | 'ADMIN' } : {}),
      ...(banned === 'true' ? { banned: true } : banned === 'false' ? { banned: false } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: String(q), mode: 'insensitive' } },
              { email: { contains: String(q), mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      banned: true,
      createdAt: true,
      avatarUrl: true,
      _count: { select: { registrations: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })

  return res.status(200).json({ data: users })
}
