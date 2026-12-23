import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import cloudinary from '@/lib/cloudinary'
import { canManageCompetition } from '@/lib/competitionAccess'
import { updateSponsorSchema } from '@/lib/schemas'
import { isOrganizerActive } from '@/lib/subscription'

export const config = { api: { bodyParser: { sizeLimit: '5mb' } } }

const sponsorSelect = { sponsorName: true, sponsorLogoUrl: true, sponsorUrl: true } as const

// PUT    — set sponsor utama (butuh langganan Organizer aktif)
// DELETE — hapus sponsor (selalu boleh, termasuk admin untuk moderasi)
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PUT' && req.method !== 'DELETE') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })
  if (!(await canManageCompetition(session.user, id))) {
    return res.status(403).json({ error: 'Akses ditolak' })
  }

  const competition = await prisma.competition.findUnique({
    where: { id },
    select: { organizerTeam: { select: { subscription: true } } },
  })
  if (!competition) return res.status(404).json({ error: 'Kompetisi tidak ditemukan' })

  if (req.method === 'DELETE') {
    const cleared = await prisma.competition.update({
      where: { id },
      data: { sponsorName: null, sponsorLogoUrl: null, sponsorUrl: null },
      select: sponsorSelect,
    })
    return res.status(200).json({ data: cleared })
  }

  if (!isOrganizerActive(competition.organizerTeam?.subscription)) {
    return res.status(403).json({ error: 'Ruang sponsor khusus tim dengan langganan Organizer' })
  }

  const parsed = updateSponsorSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })
  const { name, url, logoData, removeLogo } = parsed.data

  try {
    let logo: { sponsorLogoUrl: string | null } | undefined
    if (logoData) {
      const result = await cloudinary.uploader.upload(logoData, {
        folder: 'adupintar/sponsor-logos',
        public_id: `sponsor-${id}`,
        overwrite: true,
        transformation: [{ width: 400, height: 200, crop: 'limit', quality: 'auto' }],
      })
      logo = { sponsorLogoUrl: result.secure_url }
    } else if (removeLogo) {
      logo = { sponsorLogoUrl: null }
    }

    const updated = await prisma.competition.update({
      where: { id },
      data: { sponsorName: name, sponsorUrl: url ?? null, ...logo },
      select: sponsorSelect,
    })
    return res.status(200).json({ data: updated })
  } catch (error) {
    console.error('Update sponsor error:', error)
    return res.status(500).json({ error: 'Gagal menyimpan sponsor' })
  }
}
