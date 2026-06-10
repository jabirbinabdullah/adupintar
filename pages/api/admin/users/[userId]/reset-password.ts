import type { NextApiRequest, NextApiResponse } from 'next'
import { randomBytes } from 'crypto'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import bcrypt from 'bcryptjs'

// POST — reset password user ke password sementara yang di-generate
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session || session.user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Hanya admin yang dapat melakukan aksi ini' })
  }

  const userId = String(req.query.userId)

  // Generate password sementara 10 karakter (huruf + angka) menggunakan CSPRNG
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  const tempPassword = Array.from(randomBytes(10), (b) => chars[b % chars.length]).join('')

  const hashed = await bcrypt.hash(tempPassword, 10)
  await prisma.user.update({ where: { id: userId }, data: { password: hashed } })

  // Kembalikan password sementara agar admin bisa menyampaikan ke user
  return res.status(200).json({ tempPassword })
}
