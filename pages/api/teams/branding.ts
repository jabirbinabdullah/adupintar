import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { updateBrandingSchema } from '@/lib/schemas'
import { isOrganizerActive } from '@/lib/subscription'

// PATCH — nama tampilan & warna aksen tim (khusus ketua tim berlangganan aktif)
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PATCH') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const parsed = updateBrandingSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

  const team = await prisma.team.findUnique({
    where: { leaderId: session.user.id },
    select: { id: true, subscription: true },
  })
  if (!team) return res.status(403).json({ error: 'Hanya ketua tim yang dapat mengubah branding' })
  if (!isOrganizerActive(team.subscription)) {
    return res.status(403).json({ error: 'Branding kustom khusus tim dengan langganan Organizer' })
  }

  const updated = await prisma.team.update({
    where: { id: team.id },
    data: parsed.data,
    select: { brandName: true, brandColor: true },
  })
  return res.status(200).json({ data: updated })
}
