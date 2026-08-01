import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { assignKelasStudentsSchema } from '@/lib/schemas'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method === 'GET') {
    const kelas = await prisma.kelas.findUnique({ where: { id } })
    if (!kelas) return res.status(404).json({ error: 'Kelas tidak ditemukan' })

    const students = await prisma.user.findMany({
      where: { kelasId: id },
      select: { id: true, name: true, email: true, avatarUrl: true },
      orderBy: { name: 'asc' },
    })
    return res.status(200).json({ data: students })
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const parsed = assignKelasStudentsSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

  const kelas = await prisma.kelas.findUnique({ where: { id } })
  if (!kelas) return res.status(404).json({ error: 'Kelas tidak ditemukan' })

  const { userIds, action } = parsed.data

  if (action === 'assign') {
    await prisma.user.updateMany({
      where: { id: { in: userIds } },
      data: { kelasId: id },
    })
  } else {
    await prisma.user.updateMany({
      where: { id: { in: userIds }, kelasId: id },
      data: { kelasId: null },
    })
  }

  const students = await prisma.user.findMany({
    where: { kelasId: id },
    select: { id: true, name: true, email: true, avatarUrl: true },
    orderBy: { name: 'asc' },
  })

  return res.status(200).json({ data: students })
}
