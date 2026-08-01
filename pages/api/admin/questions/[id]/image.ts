import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import cloudinary from '@/lib/cloudinary'
import { z } from 'zod'

export const config = { api: { bodyParser: { sizeLimit: '6mb' } } }

const schema = z.object({ imageData: z.string().min(1) })

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Data gambar tidak valid' })

  try {
    const result = await cloudinary.uploader.upload(parsed.data.imageData, {
      folder: 'question-images',
      transformation: [
        { width: 800, crop: 'limit' },
        { quality: 'auto', fetch_format: 'auto' },
      ],
    })
    const question = await prisma.question.update({
      where: { id },
      data: { imageUrl: result.secure_url },
    })
    return res.status(200).json({ data: { imageUrl: question.imageUrl } })
  } catch (error) {
    console.error('Question image upload error:', error)
    return res.status(500).json({ error: 'Gagal mengupload gambar' })
  }
}
