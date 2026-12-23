import type { NextApiRequest } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { GradingInputError, gradeShortAnswerBatch } from '@/lib/assessment'
import { createNotifications } from '@/lib/notifications'
import { gradeShortAnswerSchema } from '@/lib/schemas'
import type { NextApiResponseServerIO } from '../../../../../socket'

export default async function handler(req: NextApiRequest, res: NextApiResponseServerIO) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id, questionId } = req.query
  if (typeof id !== 'string' || typeof questionId !== 'string') {
    return res.status(400).json({ error: 'ID tidak valid' })
  }

  if (req.method !== 'PATCH') return res.status(405).json({ error: 'Method not allowed' })

  const parsed = gradeShortAnswerSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Input tidak valid' })
  }

  const assessment = await prisma.assessment.findUnique({ where: { id }, select: { title: true } })
  if (!assessment) return res.status(404).json({ error: 'Ujian tidak ditemukan' })

  let userIds: string[]
  try {
    userIds = await gradeShortAnswerBatch(id, questionId, parsed.data.grades)
  } catch (error) {
    // Hanya pesan validasi kita sendiri yang boleh sampai ke klien; error lain
    // (mis. galat database) dicatat di server dan dijawab generik.
    if (error instanceof GradingInputError) {
      return res.status(error.status).json({ error: error.message })
    }
    console.error('Grade short answer error:', error)
    return res.status(500).json({ error: 'Terjadi kesalahan server' })
  }

  const io = res.socket?.server?.io
  await createNotifications(
    userIds,
    'ASSESSMENT_SCORE_UPDATED',
    `Skor ujian "${assessment.title}" kamu diperbarui setelah dinilai guru`,
    io,
    `/assessments/${id}`
  )

  return res.status(200).json({ data: { graded: userIds.length } })
}
