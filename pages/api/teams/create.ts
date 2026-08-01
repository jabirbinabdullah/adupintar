import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { validateLegacy as validate } from '@/lib/validate'
import { createTeamSchema, createTeamFromKelasSchema } from '@/lib/schemas'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session) {
    return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  }

  if (req.body?.kelasId) {
    return createTeamFromKelas(req, res, session.user.role)
  }

  const body = validate(createTeamSchema, req.body, res)
  if (!body) return

  try {
    const user = await prisma.user.findUnique({ where: { id: session.user.id } })
    if (user?.teamId) {
      return res.status(400).json({ error: 'Anda sudah tergabung dalam sebuah tim' })
    }

    const existingTeam = await prisma.team.findUnique({ where: { name: body.name } })
    if (existingTeam) {
      return res.status(409).json({ error: 'Nama tim sudah digunakan' })
    }

    const newTeam = await prisma.$transaction(async (tx) => {
      const team = await tx.team.create({
        data: { name: body.name, leader: { connect: { id: session.user.id } } },
      })
      await tx.user.update({
        where: { id: session.user.id },
        data: { team: { connect: { id: team.id } } },
      })
      return team
    })

    res.status(201).json({ data: newTeam })
  } catch (error) {
    console.error('Create team error:', error)
    res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}

// Buat tim dari roster kelas — dipakai panitia saat mendaftarkan kelas ke
// kompetisi TEAM. Nama tim default ke julukan kelas (fallback nama resmi).
async function createTeamFromKelas(
  req: NextApiRequest,
  res: NextApiResponse,
  role: 'USER' | 'ADMIN'
) {
  if (role !== 'ADMIN') {
    return res.status(403).json({ error: 'Akses ditolak' })
  }

  const body = validate(createTeamFromKelasSchema, req.body, res)
  if (!body) return

  const kelas = await prisma.kelas.findUnique({
    where: { id: body.kelasId },
    include: { students: { select: { id: true, name: true, teamId: true } } },
  })
  if (!kelas) return res.status(404).json({ error: 'Kelas tidak ditemukan' })
  if (kelas.students.length === 0) {
    return res.status(400).json({ error: 'Kelas ini belum memiliki siswa' })
  }

  const alreadyInTeam = kelas.students.filter((s) => s.teamId)
  if (alreadyInTeam.length > 0) {
    return res.status(400).json({
      error: `${alreadyInTeam.length} siswa di kelas ini sudah tergabung dalam tim lain: ${alreadyInTeam.map((s) => s.name).join(', ')}`,
    })
  }

  const name = body.name ?? kelas.nickname ?? kelas.name
  const existingTeam = await prisma.team.findUnique({ where: { name } })
  if (existingTeam) {
    return res.status(409).json({ error: 'Nama tim sudah digunakan' })
  }

  const sortedStudents = [...kelas.students].sort((a, b) => a.name.localeCompare(b.name))
  const leaderId = sortedStudents[0].id

  try {
    const newTeam = await prisma.$transaction(async (tx) => {
      const team = await tx.team.create({
        data: { name, leader: { connect: { id: leaderId } } },
      })
      await tx.user.updateMany({
        where: { id: { in: kelas.students.map((s) => s.id) } },
        data: { teamId: team.id },
      })
      return team
    })

    res.status(201).json({ data: newTeam })
  } catch (error) {
    console.error('Create team from kelas error:', error)
    res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
