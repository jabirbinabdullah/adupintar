import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { aiInsightsSchema } from '@/lib/schemas'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  if (req.method !== 'PATCH') return res.status(405).json({ error: 'Method not allowed' })

  const parsed = aiInsightsSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

  const { enabled } = parsed.data
  await prisma.user.update({
    where: { id: session.user.id },
    data: { aiInsightsEnabled: enabled },
  })

  return res.status(200).json({ data: { aiInsightsEnabled: enabled } })
}
