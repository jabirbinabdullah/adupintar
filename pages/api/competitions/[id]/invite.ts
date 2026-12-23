import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { canManageCompetition } from '@/lib/competitionAccess'
import { z } from 'zod'
import { sendInvitationEmail } from '@/lib/email'

const inviteSchema = z.object({
  email: z.string().email('Format email tidak valid'),
})

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  // Boleh kirim undangan: admin, ketua tim penyelenggara, atau peserta terdaftar
  if (!(await canManageCompetition(session.user, id))) {
    const registration = await prisma.registration.findFirst({
      where: { competitionId: id, userId: session.user.id },
    })
    if (!registration) {
      return res
        .status(403)
        .json({ error: 'Hanya penyelenggara atau peserta terdaftar yang dapat mengundang' })
    }
  }

  const parsed = inviteSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Input tidak valid' })
  }
  const { email } = parsed.data

  const competition = await prisma.competition.findUnique({ where: { id } })
  if (!competition) return res.status(404).json({ error: 'Kompetisi tidak ditemukan' })
  if (competition.status !== 'PENDING') {
    return res.status(400).json({ error: 'Hanya kompetisi berstatus PENDING yang dapat diundang' })
  }

  // Cek apakah email sudah terdaftar di kompetisi ini
  const existingUser = await prisma.user.findUnique({ where: { email } })
  if (existingUser) {
    const alreadyRegistered = await prisma.registration.findFirst({
      where: { competitionId: id, userId: existingUser.id },
    })
    if (alreadyRegistered) {
      return res
        .status(400)
        .json({ error: 'Pengguna dengan email ini sudah terdaftar di kompetisi' })
    }
  }

  // Cek undangan aktif yang belum digunakan
  const existingInvite = await prisma.invitation.findFirst({
    where: { competitionId: id, email, status: 'PENDING' },
  })
  if (existingInvite) {
    return res
      .status(400)
      .json({ error: 'Undangan untuk email ini sudah terkirim dan masih aktif' })
  }

  try {
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // 7 hari

    const invitation = await prisma.invitation.create({
      data: {
        email,
        competitionId: id,
        invitedById: session.user.id,
        expiresAt,
      },
      include: { invitedBy: true },
    })

    await sendInvitationEmail({
      to: email,
      inviterName: invitation.invitedBy.name,
      competitionName: competition.name,
      competitionType: competition.type,
      token: invitation.token,
    })

    res.status(201).json({ data: { message: `Undangan berhasil dikirim ke ${email}` } })
  } catch (error) {
    console.error('Invite error:', error)
    res.status(500).json({ error: 'Gagal mengirim undangan. Periksa konfigurasi email.' })
  }
}
