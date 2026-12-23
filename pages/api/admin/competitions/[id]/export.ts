import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { buildCompetitionWorkbook, sendWorkbook } from '@/lib/competitionExport'

// Export admin — selalu lengkap (email + semua sheet lanjutan). Ketua tim
// penyelenggara memakai /api/competitions/[id]/export.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  try {
    const result = await buildCompetitionWorkbook(String(req.query.id), {
      includeEmails: true,
      includeAdvanced: true,
    })
    if (!result) return res.status(404).json({ error: 'Kompetisi tidak ditemukan' })
    return sendWorkbook(res, result.workbook, result.name)
  } catch (error) {
    console.error('Export error:', error)
    return res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
