import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import cloudinary from '@/lib/cloudinary'
import formidable from 'formidable'
import fs from 'fs'

export const config = { api: { bodyParser: false } }

// target: 'user' | 'team'
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const target = (req.query.target as string) ?? 'user'

  const form = formidable({ maxFileSize: 5 * 1024 * 1024, uploadDir: '/tmp', keepExtensions: true }) // 5 MB
  const [, files] = await form.parse(req)
  const file = Array.isArray(files.avatar) ? files.avatar[0] : files.avatar

  if (!file) return res.status(400).json({ error: 'Tidak ada file yang dikirim' })

  const mimeOk = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(
    file.mimetype ?? ''
  )
  if (!mimeOk) return res.status(400).json({ error: 'Format file harus JPG, PNG, WebP, atau GIF' })

  try {
    const result = await cloudinary.uploader.upload(file.filepath, {
      folder: 'adupintar/avatars',
      transformation: [{ width: 200, height: 200, crop: 'fill', gravity: 'face' }],
      public_id: `${target}-${session.user.id}`,
      overwrite: true,
    })

    fs.unlinkSync(file.filepath)

    const avatarUrl = result.secure_url

    if (target === 'team') {
      // Hanya leader tim yang bisa ganti avatar tim
      const team = await prisma.team.findFirst({
        where: { leaderId: session.user.id },
      })
      if (!team) return res.status(403).json({ error: 'Anda bukan leader tim' })
      await prisma.team.update({ where: { id: team.id }, data: { avatarUrl } })
    } else {
      await prisma.user.update({ where: { id: session.user.id }, data: { avatarUrl } })
    }

    return res.status(200).json({ data: { avatarUrl } })
  } catch (error) {
    console.error('Upload avatar error:', error)
    return res.status(500).json({ error: 'Gagal mengupload gambar' })
  }
}
