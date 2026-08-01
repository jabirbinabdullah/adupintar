import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { z } from 'zod'

const createSchema = z.object({
  name: z.string().min(2).max(50),
  slug: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, 'Slug hanya huruf kecil, angka, dan tanda hubung'),
  description: z.string().max(200).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  icon: z.string().max(10).optional(),
  parentId: z.string().optional().nullable(),
})

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  if (req.method === 'GET') {
    const categories = await prisma.category.findMany({
      orderBy: { name: 'asc' },
      include: {
        children: { select: { id: true, name: true } },
        _count: { select: { questions: true } },
      },
    })
    return res.status(200).json({ data: categories })
  }

  if (req.method === 'POST') {
    const parsed = createSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

    const { name, slug, description, color, icon, parentId } = parsed.data
    try {
      const category = await prisma.category.create({
        data: {
          name,
          slug,
          description,
          color: color ?? '#6366f1',
          icon: icon ?? '📚',
          parentId: parentId ?? null,
        },
      })
      return res.status(201).json({ data: category })
    } catch {
      return res.status(400).json({ error: 'Nama atau slug sudah digunakan' })
    }
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
