import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { z } from 'zod'

const updateSchema = z.object({
  name: z.string().min(2).max(50).optional(),
  description: z.string().max(200).optional().nullable(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  icon: z.string().max(10).optional(),
})

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method === 'PATCH') {
    const parsed = updateSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })
    const category = await prisma.category.update({ where: { id }, data: parsed.data })
    return res.status(200).json({ data: category })
  }

  if (req.method === 'DELETE') {
    const count = await prisma.question.count({ where: { categoryId: id } })
    if (count > 0)
      return res.status(400).json({
        error: `Kategori ini masih memiliki ${count} soal. Pindahkan atau hapus soal terlebih dahulu.`,
      })
    await prisma.category.delete({ where: { id } })
    return res.status(200).json({ data: { message: 'Kategori berhasil dihapus' } })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
