import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { reportCheatEventsSchema } from '@/lib/schemas'
import { rateLimit } from '@/lib/rateLimit'
import { loadAttemptEnforceExpiry } from '@/lib/assessment'
import type { Prisma } from '@prisma/client'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { attemptId } = req.query
  if (typeof attemptId !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  // Keyed per-user (bukan per-IP) karena satu sekolah biasanya berbagi satu
  // IP publik (NAT) — rate limit per-IP bisa memblokir siswa lain yang sah.
  const rl = await rateLimit(`assessment-events:${session.user.id}`, 30, 60)
  if (!rl.success) {
    return res.status(429).json({ error: 'Terlalu banyak event dikirim' })
  }

  const parsed = reportCheatEventsSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

  const attempt = await loadAttemptEnforceExpiry(attemptId)
  if (!attempt) return res.status(404).json({ error: 'Attempt tidak ditemukan' })
  if (attempt.userId !== session.user.id) return res.status(403).json({ error: 'Akses ditolak' })

  // Attempt yang sudah final (submit atau auto-submit) diam-diam mengabaikan
  // event yang terlambat sampai — jangan gagalkan pengalaman ujian siswa
  // hanya karena beacon anti-cheat nyasar setelah selesai.
  if (attempt.status !== 'IN_PROGRESS') {
    return res.status(200).json({ data: { accepted: 0 } })
  }

  const { events } = parsed.data
  await prisma.antiCheatEvent.createMany({
    data: events.map((e) => ({
      attemptId,
      type: e.type,
      occurredAt: e.occurredAt,
      meta: (e.meta as Prisma.InputJsonValue | undefined) ?? undefined,
    })),
  })

  return res.status(200).json({ data: { accepted: events.length } })
}
