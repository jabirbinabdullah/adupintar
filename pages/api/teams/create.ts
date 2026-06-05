import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { validateLegacy as validate } from '@/lib/validate'
import { createTeamSchema } from '@/lib/schemas'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session) {
    return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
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
