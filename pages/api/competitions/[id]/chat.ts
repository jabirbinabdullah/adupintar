import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { validateLegacy } from '@/lib/validate'
import { idParamSchema, sendChatMessageSchema } from '@/lib/schemas'
import type { NextApiResponseServerIO } from '../../socket'

export default async function handler(req: NextApiRequest, res: NextApiResponseServerIO) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  // Validasi route param — req.query.id bisa array jika URL aneh
  const params = validateLegacy(idParamSchema, req.query, res)
  if (!params) return
  const { id: competitionId } = params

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
    const body = validateLegacy(sendChatMessageSchema, req.body, res)
    if (!body) return

    const message = await prisma.chatMessage.create({
      data: { competitionId, userId: session.user.id, content: body.content },
      include: { user: { select: { id: true, name: true, avatarUrl: true } } },
    })

    // Broadcast ke semua yang sedang melihat halaman ini
    res.socket?.server?.io?.to(`comp:${competitionId}`).emit('chat-message', message)

    return res.status(201).json({ data: message })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
