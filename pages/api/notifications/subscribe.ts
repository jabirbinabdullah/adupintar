import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { z } from 'zod'

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
})

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  if (req.method === 'POST') {
    const parsed = subscribeSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Data subscription tidak valid' })

    const { endpoint, keys } = parsed.data

    await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { endpoint, p256dh: keys.p256dh, auth: keys.auth, userId: session.user.id },
      update: { p256dh: keys.p256dh, auth: keys.auth, userId: session.user.id },
    })

    return res.status(200).json({ data: { message: 'Subscription berhasil disimpan' } })
  }

  if (req.method === 'DELETE') {
    const { endpoint } = req.body as { endpoint?: string }
    if (!endpoint) return res.status(400).json({ error: 'Endpoint wajib diisi' })

    await prisma.pushSubscription.deleteMany({
      where: { endpoint, userId: session.user.id },
    })

    return res.status(200).json({ data: { message: 'Subscription dihapus' } })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
