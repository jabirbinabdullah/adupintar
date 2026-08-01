import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import type { NextApiResponseServerIO } from '../../../socket'

// DELETE — admin hapus pesan (soft delete)
export default async function handler(req: NextApiRequest, res: NextApiResponseServerIO) {
  if (req.method !== 'DELETE') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN')
    return res.status(403).json({ error: 'Hanya admin yang dapat menghapus pesan' })

  const competitionId = String(req.query.id)
  const messageId = String(req.query.messageId)

  await prisma.chatMessage.update({
    where: { id: messageId },
    data: { deleted: true },
  })

  res.socket?.server?.io?.to(`comp:${competitionId}`).emit('chat-deleted', messageId)

  return res.status(200).json({ ok: true })
}
