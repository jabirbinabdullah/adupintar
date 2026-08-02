import type { NextApiRequest } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { createNotifications } from '@/lib/notifications'
import type { NextApiResponseServerIO } from '../../../socket'

export default async function handler(req: NextApiRequest, res: NextApiResponseServerIO) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const assessment = await prisma.assessment.findUnique({
    where: { id },
    include: {
      _count: { select: { questions: true } },
      targets: { include: { kelas: { select: { id: true } } } },
    },
  })
  if (!assessment) return res.status(404).json({ error: 'Ujian tidak ditemukan' })
  if (assessment.status !== 'DRAFT') {
    return res.status(400).json({ error: 'Hanya ujian berstatus Draf yang bisa dipublikasikan' })
  }
  if (assessment._count.questions === 0) {
    return res.status(400).json({ error: 'Tambahkan minimal 1 soal sebelum publikasi' })
  }
  if (assessment.targets.length === 0) {
    return res.status(400).json({ error: 'Pilih minimal 1 kelas target sebelum publikasi' })
  }

  const updated = await prisma.assessment.update({
    where: { id },
    data: { status: 'PUBLISHED' },
  })

  const kelasIds = assessment.targets.map((t) => t.kelas.id)
  const students = await prisma.user.findMany({
    where: { kelasId: { in: kelasIds } },
    select: { id: true },
  })
  const io = res.socket?.server?.io
  await createNotifications(
    students.map((s) => s.id),
    'ASSESSMENT_PUBLISHED',
    `Ujian baru "${assessment.title}" sudah tersedia`,
    io,
    `/assessments/${id}`
  )

  return res.status(200).json({ data: updated })
}
