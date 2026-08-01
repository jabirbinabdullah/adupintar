import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { recordActivity } from '@/lib/activity'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { token } = req.query
  if (typeof token !== 'string') return res.status(400).json({ error: 'Token tidak valid' })

  const invitation = await prisma.invitation.findUnique({
    where: { token },
    include: { competition: true },
  })

  if (!invitation) return res.status(404).json({ error: 'Undangan tidak ditemukan' })
  if (invitation.status !== 'PENDING') {
    return res.status(400).json({ error: 'Undangan ini sudah digunakan atau telah kedaluwarsa' })
  }
  if (new Date() > invitation.expiresAt) {
    await prisma.invitation.update({ where: { token }, data: { status: 'EXPIRED' } })
    return res.status(400).json({ error: 'Undangan telah kedaluwarsa' })
  }
  if (invitation.competition.status !== 'PENDING') {
    return res.status(400).json({ error: 'Kompetisi ini sudah dimulai atau selesai' })
  }

  const user = await prisma.user.findUnique({ where: { id: session.user.id } })
  if (!user) return res.status(404).json({ error: 'Pengguna tidak ditemukan' })

  // Cek sudah terdaftar
  const alreadyRegistered = await prisma.registration.findFirst({
    where: { competitionId: invitation.competitionId, userId: user.id },
  })
  if (alreadyRegistered) {
    return res.status(400).json({ error: 'Anda sudah terdaftar di kompetisi ini' })
  }

  // Untuk kompetisi TEAM, user harus punya tim
  if (invitation.competition.type === 'TEAM' && !user.teamId) {
    return res
      .status(400)
      .json({ error: 'Anda harus bergabung ke tim terlebih dahulu untuk mendaftar kompetisi ini' })
  }

  try {
    await prisma.$transaction([
      prisma.registration.create({
        data:
          invitation.competition.type === 'TEAM'
            ? { competitionId: invitation.competitionId, teamId: user.teamId! }
            : { competitionId: invitation.competitionId, userId: user.id },
      }),
      prisma.invitation.update({
        where: { token },
        data: { status: 'ACCEPTED' },
      }),
    ])

    await recordActivity(
      user.id,
      'JOINED_COMPETITION',
      `${user.name} mendaftar ke kompetisi "${invitation.competition.name}" via undangan`,
      invitation.competitionId
    )

    res.status(200).json({
      data: {
        message: `Berhasil mendaftar ke kompetisi "${invitation.competition.name}"`,
        competitionId: invitation.competitionId,
      },
    })
  } catch (error) {
    console.error('Accept invite error:', error)
    res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
