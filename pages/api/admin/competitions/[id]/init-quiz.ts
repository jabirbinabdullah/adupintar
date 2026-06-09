import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  const competition = await prisma.competition.findUnique({ where: { id } })
  if (!competition) return res.status(404).json({ error: 'Kompetisi tidak ditemukan' })

  // Jika sudah punya quiz, kembalikan quiz yang ada
  if (competition.quizId) {
    const quiz = await prisma.quiz.findUnique({ where: { id: competition.quizId } })
    return res.status(200).json({ data: quiz })
  }

  // Buat quiz baru dan hubungkan ke kompetisi
  const quiz = await prisma.quiz.create({
    data: {
      name: `Paket Soal — ${competition.name}`,
      shuffleQuestions: true,
      shuffleOptions: true,
      createdById: session.user.id,
    },
  })
  await prisma.competition.update({ where: { id }, data: { quizId: quiz.id } })

  return res.status(201).json({ data: quiz })
}
