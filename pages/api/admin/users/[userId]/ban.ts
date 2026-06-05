import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session || session.user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Hanya admin yang dapat melakukan aksi ini' })
  }

  const userId = String(req.query.userId)
  if (userId === session.user.id) {
    return res.status(400).json({ error: 'Tidak dapat men-ban diri sendiri' })
  }

  // POST = ban, DELETE = unban
  if (req.method === 'POST') {
    await prisma.user.update({ where: { id: userId }, data: { banned: true } })
    return res.status(200).json({ banned: true })
  }

  if (req.method === 'DELETE') {
    await prisma.user.update({ where: { id: userId }, data: { banned: false } })
    return res.status(200).json({ banned: false })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
