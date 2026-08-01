import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { createKelasSchema } from '@/lib/schemas'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  if (req.method === 'GET') {
    const kelasList = await prisma.kelas.findMany({
      orderBy: [{ gradeLevel: 'asc' }, { name: 'asc' }],
      include: {
        school: { select: { id: true, name: true } },
        _count: { select: { students: true } },
      },
    })
    return res.status(200).json({ data: kelasList })
  }

  if (req.method === 'POST') {
    const parsed = createKelasSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

    const school = await prisma.school.findUnique({ where: { id: parsed.data.schoolId } })
    if (!school) return res.status(400).json({ error: 'Sekolah tidak ditemukan' })

    try {
      const kelas = await prisma.kelas.create({ data: parsed.data })
      return res.status(201).json({ data: kelas })
    } catch {
      return res.status(409).json({ error: 'Nama kelas sudah digunakan di sekolah ini' })
    }
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
