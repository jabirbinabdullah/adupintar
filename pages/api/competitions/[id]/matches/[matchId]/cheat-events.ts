import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { reportCheatEventsSchema } from '@/lib/schemas'
import { rateLimit } from '@/lib/rateLimit'
import type { Prisma } from '@prisma/client'

// Tangkap sinyal anti-cheat (tab-switch/blur, copy/paste) selama match live kompetisi
// tipe QUIZ — dikirim dari app/quiz/[quizId]/page.tsx lewat useAntiCheatCapture, dengan
// pola yang sama dengan pages/api/assessments/attempts/[attemptId]/events.ts.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { id, matchId } = req.query
  if (typeof id !== 'string' || typeof matchId !== 'string') {
    return res.status(400).json({ error: 'ID tidak valid' })
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  // Keyed per-user (bukan per-IP) — lihat alasan yang sama di events.ts asesmen.
  const rl = await rateLimit(`quiz-cheat-events:${session.user.id}`, 30, 60)
  if (!rl.success) {
    return res.status(429).json({ error: 'Terlalu banyak event dikirim' })
  }

  const parsed = reportCheatEventsSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: {
      competitionId: true,
      status: true,
      competition: { select: { type: true } },
      participant1: { select: { userId: true } },
      participant2: { select: { userId: true } },
    },
  })
  if (!match || match.competitionId !== id || match.competition.type !== 'QUIZ') {
    return res.status(404).json({ error: 'Match tidak ditemukan' })
  }

  const isParticipant =
    match.participant1?.userId === session.user.id || match.participant2?.userId === session.user.id
  if (!isParticipant) return res.status(403).json({ error: 'Akses ditolak' })

  // Match yang sudah selesai diam-diam mengabaikan event yang terlambat sampai — jangan
  // gagalkan pengalaman kuis siswa hanya karena beacon anti-cheat nyasar setelah selesai.
  if (match.status !== 'IN_PROGRESS') {
    return res.status(200).json({ data: { accepted: 0 } })
  }

  const { events } = parsed.data
  await prisma.antiCheatEvent.createMany({
    data: events.map((e) => ({
      competitionId: id,
      matchId,
      userId: session.user.id,
      type: e.type,
      occurredAt: e.occurredAt,
      meta: (e.meta as Prisma.InputJsonValue | undefined) ?? undefined,
    })),
  })

  return res.status(200).json({ data: { accepted: events.length } })
}
