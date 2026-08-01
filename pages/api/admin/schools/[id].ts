import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { updateSchoolSchema } from '@/lib/schemas'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method === 'PATCH') {
    const parsed = updateSchoolSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

    const school = await prisma.school.update({ where: { id }, data: parsed.data })
    return res.status(200).json({ data: school })
  }

  if (req.method === 'DELETE') {
    const count = await prisma.kelas.count({ where: { schoolId: id } })
    if (count > 0) {
      return res.status(400).json({
        error: `Sekolah ini masih memiliki ${count} kelas. Hapus atau pindahkan kelas terlebih dahulu.`,
      })
    }
    await prisma.school.delete({ where: { id } })
    return res.status(200).json({ data: { message: 'Sekolah berhasil dihapus' } })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
