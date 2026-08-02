import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { assignAssessmentKelasSchema } from '@/lib/schemas'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method !== 'PUT') return res.status(405).json({ error: 'Method not allowed' })

  const parsed = assignAssessmentKelasSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

  const assessment = await prisma.assessment.findUnique({ where: { id } })
  if (!assessment) return res.status(404).json({ error: 'Ujian tidak ditemukan' })

  const { kelasIds } = parsed.data
  const found = await prisma.kelas.count({ where: { id: { in: kelasIds } } })
  if (found !== kelasIds.length) {
    return res.status(400).json({ error: 'Ada kelas yang tidak ditemukan' })
  }

  const targets = await prisma.$transaction(async (tx) => {
    await tx.assessmentKelas.deleteMany({ where: { assessmentId: id } })
    await tx.assessmentKelas.createMany({
      data: kelasIds.map((kelasId) => ({ assessmentId: id, kelasId })),
    })
    return tx.assessmentKelas.findMany({
      where: { assessmentId: id },
      include: { kelas: { select: { id: true, name: true, nickname: true } } },
    })
  })

  return res.status(200).json({ data: targets })
}
