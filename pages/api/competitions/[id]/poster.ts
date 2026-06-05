import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import cloudinary from '@/lib/cloudinary'

export const config = { api: { bodyParser: { sizeLimit: '5mb' } } }

// POST — upload poster kompetisi (base64 data URL)
// Hanya admin yang bisa mengakses endpoint ini
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session || session.user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Hanya admin yang dapat mengupload poster' })
  }

  const competitionId = String(req.query.id)
  const { imageData } = req.body as { imageData?: string }

  if (!imageData || !imageData.startsWith('data:image/')) {
    return res.status(400).json({ error: 'Data gambar tidak valid' })
  }

  try {
    const result = await cloudinary.uploader.upload(imageData, {
      folder:         'adupintar/competition-posters',
      public_id:      `comp-${competitionId}`,
      overwrite:      true,
      transformation: [{ width: 800, height: 450, crop: 'fill', quality: 'auto' }],
    })

    const competition = await prisma.competition.update({
      where: { id: competitionId },
      data:  { posterUrl: result.secure_url },
      select: { id: true, posterUrl: true },
    })

    return res.status(200).json({ data: competition })
  } catch (error) {
    console.error('Upload poster error:', error)
    return res.status(500).json({ error: 'Gagal mengupload poster' })
  }
}
