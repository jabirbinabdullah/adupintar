import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import type { NextApiResponseServerIO } from '../../socket'

export default async function handler(req: NextApiRequest, res: NextApiResponseServerIO) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const competitionId = String(req.query.id)

  // GET — ambil 50 pesan terbaru
  if (req.method === 'GET') {
    const messages = await prisma.chatMessage.findMany({
      where: { competitionId, deleted: false },
      orderBy: { createdAt: 'asc' },
      take: 50,
      include: { user: { select: { id: true, name: true, avatarUrl: true } } },
    })
    return res.status(200).json({ data: messages })
  }

  // POST — kirim pesan baru
  if (req.method === 'POST') {
    const { content } = req.body as { content?: string }
    if (!content?.trim() || content.length > 500) {
      return res.status(400).json({ error: 'Pesan tidak valid (maks. 500 karakter)' })
    }

    const message = await prisma.chatMessage.create({
      data: { competitionId, userId: session.user.id, content: content.trim() },
      include: { user: { select: { id: true, name: true, avatarUrl: true } } },
    })

    // Broadcast ke semua yang sedang melihat halaman ini
    res.socket?.server?.io?.to(`comp:${competitionId}`).emit('chat-message', message)

    return res.status(201).json({ data: message })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
