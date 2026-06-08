import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { z } from 'zod'

const createSchema = z.object({
  name: z.string().min(3).max(100),
  description: z.string().max(300).optional(),
  shuffleQuestions: z.boolean().optional(),
  shuffleOptions: z.boolean().optional(),
})

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  if (req.method === 'GET') {
    const quizzes = await prisma.quiz.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { questions: true } },
        createdBy: { select: { name: true } },
      },
    })
    return res.status(200).json({ data: quizzes })
  }

  if (req.method === 'POST') {
    const parsed = createSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })
    const quiz = await prisma.quiz.create({
      data: { ...parsed.data, createdById: session.user.id },
    })
    return res.status(201).json({ data: quiz })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
