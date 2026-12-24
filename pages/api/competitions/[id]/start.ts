import type { NextApiRequest } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { canManageCompetition } from '@/lib/competitionAccess'
import type { Registration } from '@prisma/client'
import { createNotifications } from '@/lib/notifications'
import type { NextApiResponseServerIO } from '../../socket'
import { seedDoubleEliminationBracket } from '@/lib/doubleElimination'
import { seedSwissBracket } from '@/lib/swissSystem'

function shuffle<T>(array: T[]): T[] {
  const result = [...array]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

export default async function handler(req: NextApiRequest, res: NextApiResponseServerIO) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session) {
    return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  }

  const competitionId = String(req.query.id)
  if (!(await canManageCompetition(session.user, competitionId))) {
    return res.status(403).json({
      error: 'Akses ditolak. Hanya admin atau ketua tim penyelenggara yang dapat memulai kompetisi',
    })
  }

  try {
    const competition = await prisma.competition.findUnique({
      where: { id: competitionId },
      include: { registrations: true },
    })

    if (!competition || competition.status !== 'PENDING') {
      return res.status(400).json({ error: 'Kompetisi tidak bisa dimulai' })
    }

    if (competition.format === 'SINGLE_ELIMINATION') {
      if (competition.registrations.length < 2) {
        return res.status(400).json({ error: 'Single elimination membutuhkan minimal 2 peserta' })
      }
      const registrations = shuffle(competition.registrations)
      const matches = registrations.flatMap((reg, i) => {
        if (i % 2 !== 0) return []
        const opponent = registrations[i + 1]
        return [
          {
            competitionId: competition.id,
            round: 1,
            participant1Id: reg.id,
            participant2Id: opponent?.id ?? null,
            ...(opponent ? {} : { winnerId: reg.id, status: 'FINISHED' as const }),
          },
        ]
      })

      await prisma.$transaction([
        prisma.match.createMany({ data: matches }),
        prisma.competition.update({
          where: { id: competition.id },
          data: { status: 'IN_PROGRESS' },
        }),
      ])
    } else if (competition.format === 'ROUND_ROBIN') {
      const regs = competition.registrations
      if (regs.length < 2) {
        return res.status(400).json({ error: 'Round robin membutuhkan minimal 2 peserta' })
      }

      const matches = regs.flatMap((reg: Registration, i: number) =>
        regs.slice(i + 1).map((opp: Registration) => ({
          competitionId: competition.id,
          round: 1,
          participant1Id: reg.id,
          participant2Id: opp.id,
        }))
      )

      const standings = regs.map((reg: Registration) => ({
        competitionId: competition.id,
        registrationId: reg.id,
      }))

      await prisma.$transaction([
        prisma.leagueStanding.createMany({ data: standings }),
        prisma.match.createMany({ data: matches }),
        prisma.competition.update({
          where: { id: competition.id },
          data: { status: 'IN_PROGRESS' },
        }),
      ])
    } else if (competition.format === 'DOUBLE_ELIMINATION') {
      if (competition.registrations.length < 2) {
        return res.status(400).json({ error: 'Double elimination membutuhkan minimal 2 peserta' })
      }
      const bracketMatches = seedDoubleEliminationBracket(
        competition.registrations.map((r) => r.id)
      ).map((m) => ({ ...m, competitionId: competition.id }))

      await prisma.$transaction([
        prisma.match.createMany({ data: bracketMatches }),
        prisma.competition.update({
          where: { id: competition.id },
          data: { status: 'IN_PROGRESS' },
        }),
      ])
    } else if (competition.format === 'SWISS') {
      const regs = competition.registrations
      if (regs.length < 2) {
        return res.status(400).json({ error: 'Swiss membutuhkan minimal 2 peserta' })
      }

      const bracketMatches = seedSwissBracket(regs.map((r) => r.id)).map((m) => ({
        ...m,
        competitionId: competition.id,
      }))
      const standings = regs.map((reg: Registration) => ({
        competitionId: competition.id,
        registrationId: reg.id,
      }))

      await prisma.$transaction([
        prisma.leagueStanding.createMany({ data: standings }),
        prisma.match.createMany({ data: bracketMatches }),
        prisma.competition.update({
          where: { id: competition.id },
          data: { status: 'IN_PROGRESS' },
        }),
      ])

      // Bye ronde 1 (peserta ganjil) langsung FINISHED saat dibuat — tidak lewat handler
      // PUT biasa, jadi poin kemenangannya di-kreditkan manual di sini.
      const byeWinnerId = bracketMatches.find((m) => m.status === 'FINISHED')?.winnerId
      if (byeWinnerId) {
        await prisma.leagueStanding.updateMany({
          where: { competitionId: competition.id, registrationId: byeWinnerId },
          data: { wins: { increment: 1 }, points: { increment: 3 }, played: { increment: 1 } },
        })
      }
    } else {
      return res.status(400).json({ error: 'Format kompetisi ini belum didukung' })
    }

    // Ambil userId dari semua peserta untuk kirim notifikasi
    const regsWithUser = await prisma.registration.findMany({
      where: { competitionId: competition.id },
      include: { user: true, team: { include: { members: true } } },
    })
    const userIds = regsWithUser.flatMap((r) =>
      r.user ? [r.user.id] : (r.team?.members.map((m) => m.id) ?? [])
    )

    const io = res.socket?.server?.io
    await createNotifications(
      userIds,
      'COMPETITION_STARTED',
      `Kompetisi "${competition.name}" telah dimulai! Cek jadwal pertandinganmu.`,
      io
    )

    res.status(200).json({ data: { message: 'Kompetisi berhasil dimulai' } })
  } catch (error) {
    console.error('Start competition error:', error)
    res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
