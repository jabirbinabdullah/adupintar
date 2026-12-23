import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { listTeamSubscriptions } from '@/lib/adminSubscriptions'

const querySchema = z.object({ q: z.string().trim().max(100).default('') })

// GET — daftar tim beserta status langganannya
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const parsed = querySchema.safeParse(req.query)
  if (!parsed.success) return res.status(400).json({ error: 'Pencarian tidak valid' })

  return res.status(200).json({ data: await listTeamSubscriptions(parsed.data.q) })
}
