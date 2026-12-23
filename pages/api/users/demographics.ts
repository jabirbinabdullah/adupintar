import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { updateDemographicsSchema } from '@/lib/schemas'

// PUT    — simpan profil demografis opsional milik sendiri (wajib consent: true)
// DELETE — cabut persetujuan; datanya dihapus, bukan disembunyikan
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PUT' && req.method !== 'DELETE') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  const userId = session.user.id

  if (req.method === 'DELETE') {
    await prisma.userDemographics.deleteMany({ where: { userId } })
    return res.status(200).json({ data: { message: 'Data profil demografis dihapus' } })
  }

  const parsed = updateDemographicsSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })
  const { gender, birthYear, country, province } = parsed.data
  const data = { gender, birthYear, country, province }

  await prisma.userDemographics.upsert({
    where: { userId },
    create: { userId, ...data },
    update: { ...data, consentAt: new Date() },
  })
  return res.status(200).json({ data })
}
