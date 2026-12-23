import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { canManageCompetition } from '@/lib/competitionAccess'
import { imageDataSchema } from '@/lib/schemas'
import cloudinary from '@/lib/cloudinary'

export const config = { api: { bodyParser: { sizeLimit: '5mb' } } }

// POST — upload poster kompetisi (base64 data URL)
// Hanya admin atau ketua tim penyelenggara
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const competitionId = String(req.query.id)
  if (!(await canManageCompetition(session.user, competitionId))) {
    return res.status(403).json({ error: 'Hanya penyelenggara yang dapat mengupload poster' })
  }

  const parsed = imageDataSchema.safeParse(req.body?.imageData)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })
  const imageData = parsed.data

  try {
    const result = await cloudinary.uploader.upload(imageData, {
      folder: 'adupintar/competition-posters',
      public_id: `comp-${competitionId}`,
      overwrite: true,
      transformation: [{ width: 800, height: 450, crop: 'fill', quality: 'auto' }],
    })

    const competition = await prisma.competition.update({
      where: { id: competitionId },
      data: { posterUrl: result.secure_url },
      select: { id: true, posterUrl: true },
    })

    return res.status(200).json({ data: competition })
  } catch (error) {
    console.error('Upload poster error:', error)
    return res.status(500).json({ error: 'Gagal mengupload poster' })
  }
}
