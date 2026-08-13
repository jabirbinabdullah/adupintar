import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { createNotifications } from '@/lib/notifications'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { duelId } = req.query
  if (typeof duelId !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const duel = await prisma.duel.findUnique({ where: { id: duelId } })
  if (!duel) return res.status(404).json({ error: 'Duel tidak ditemukan' })
  if (duel.opponentId !== session.user.id) return res.status(403).json({ error: 'Akses ditolak' })
  if (duel.status !== 'PENDING') {
    return res.status(400).json({ error: 'Tantangan ini sudah direspons' })
  }

  await prisma.duel.update({
    where: { id: duelId },
    data: { status: 'ACTIVE', respondedAt: new Date() },
  })

  await createNotifications(
    [duel.challengerId],
    'DUEL_YOUR_TURN',
    'Tantangan duelmu diterima! Giliranmu sekarang.',
    undefined,
    `/duel/${duelId}/play`
  )

  return res.status(200).json({ data: { duelId, status: 'ACTIVE' } })
}
