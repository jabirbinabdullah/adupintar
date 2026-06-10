import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { createNotifications } from '@/lib/notifications'
import type { NextApiResponseServerIO } from '../../../socket'

export default async function handler(req: NextApiRequest, res: NextApiResponseServerIO) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const competitionId = String(req.query.id)
  const { message } = req.body as { message?: string }

  if (!message || message.trim().length < 5) {
    return res.status(400).json({ error: 'Pesan minimal 5 karakter' })
  }
  if (message.trim().length > 300) {
    return res.status(400).json({ error: 'Pesan maksimal 300 karakter' })
  }

  try {
    const competition = await prisma.competition.findUnique({
      where: { id: competitionId },
      include: {
        registrations: {
          include: {
            user: true,
            team: { include: { members: true } },
          },
        },
      },
    })

    if (!competition) return res.status(404).json({ error: 'Kompetisi tidak ditemukan' })

    // Kumpulkan semua userId peserta (user langsung + anggota tim)
    const userIds = competition.registrations.flatMap((r) =>
      r.user ? [r.user.id] : (r.team?.members.map((m) => m.id) ?? [])
    )

    if (userIds.length === 0) {
      return res.status(400).json({ error: 'Tidak ada peserta untuk dikirim notifikasi' })
    }

    // Kirim notifikasi — gunakan COMPETITION_STARTED sebagai tipe broadcast
    // (tipe paling relevan yang sudah ada di schema)
    const io = res.socket?.server?.io
    await createNotifications(
      userIds,
      'COMPETITION_STARTED',
      `[${competition.name}] ${message.trim()}`,
      io
    )

    // Broadcast via Socket.io ke room kompetisi (untuk update real-time)
    if (io) {
      io.to(`comp:${competitionId}`).emit('broadcast', {
        message: message.trim(),
        competitionName: competition.name,
        sentAt: new Date().toISOString(),
      })
    }

    return res.status(200).json({
      data: { sent: userIds.length, message: 'Pengumuman berhasil dikirim' },
    })
  } catch (error) {
    console.error('Broadcast error:', error)
    return res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
