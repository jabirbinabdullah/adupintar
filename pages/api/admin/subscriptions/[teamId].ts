import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { updateSubscriptionSchema } from '@/lib/schemas'

// PUT — set manual plan/status/periodEnd sebuah tim. Pembayaran terjadi di luar
// aplikasi; admin mengisi ini setelah menerima buktinya.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PUT') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { teamId } = req.query
  if (typeof teamId !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  const parsed = updateSubscriptionSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { id: true } })
  if (!team) return res.status(404).json({ error: 'Tim tidak ditemukan' })

  const subscription = await prisma.subscription.upsert({
    where: { teamId },
    create: { teamId, ...parsed.data },
    update: parsed.data,
    select: { plan: true, status: true, periodEnd: true },
  })
  return res.status(200).json({ data: subscription })
}
