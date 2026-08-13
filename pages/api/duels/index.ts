import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { rateLimit } from '@/lib/rateLimit'
import { createDuelSchema } from '@/lib/schemas'
import { createNotifications } from '@/lib/notifications'
import { isMutualFollow, getDuelInboxForUser } from '@/lib/duel'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  if (req.method === 'GET') {
    const inbox = await getDuelInboxForUser(session.user.id)
    return res.status(200).json({ data: inbox })
  }

  if (req.method === 'POST') {
    const rl = await rateLimit(`duel-challenge:${session.user.id}`, 10, 300)
    if (!rl.success)
      return res.status(429).json({ error: 'Terlalu banyak tantangan, coba lagi nanti' })

    const parsed = createDuelSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })
    const { opponentId, quizId } = parsed.data

    if (opponentId === session.user.id) {
      return res.status(400).json({ error: 'Tidak dapat menantang diri sendiri' })
    }

    const [opponent, quiz, mutual] = await Promise.all([
      prisma.user.findUnique({ where: { id: opponentId }, select: { id: true } }),
      prisma.quiz.findUnique({ where: { id: quizId }, select: { id: true } }),
      isMutualFollow(session.user.id, opponentId),
    ])
    if (!opponent) return res.status(404).json({ error: 'Lawan tidak ditemukan' })
    if (!quiz) return res.status(404).json({ error: 'Kuis tidak ditemukan' })
    if (!mutual) {
      return res.status(403).json({ error: 'Kamu dan lawan harus saling follow untuk bisa duel' })
    }

    const duel = await prisma.duel.create({
      data: { challengerId: session.user.id, opponentId, quizId },
    })

    await createNotifications(
      [opponentId],
      'DUEL_CHALLENGED',
      `${session.user.name} menantangmu duel kuis!`,
      undefined,
      `/duel/${duel.id}`
    )

    return res.status(201).json({ data: { duelId: duel.id } })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
