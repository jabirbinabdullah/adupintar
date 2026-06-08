import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import type { NextApiResponseServerIO } from '../../../socket'
import { createNotifications } from '@/lib/notifications'
import { recordActivity } from '@/lib/activity'

// Kalkulasi ulang standing round robin setelah match selesai
async function updateRoundRobinStanding(
  competitionId: string,
  p1Id: string,
  p2Id: string,
  winnerId: string | null
) {
  if (winnerId === p1Id) {
    await Promise.all([
      prisma.leagueStanding.updateMany({
        where: { competitionId, registrationId: p1Id },
        data: { wins: { increment: 1 }, points: { increment: 3 }, played: { increment: 1 } },
      }),
      prisma.leagueStanding.updateMany({
        where: { competitionId, registrationId: p2Id },
        data: { losses: { increment: 1 }, played: { increment: 1 } },
      }),
    ])
  } else if (winnerId === p2Id) {
    await Promise.all([
      prisma.leagueStanding.updateMany({
        where: { competitionId, registrationId: p2Id },
        data: { wins: { increment: 1 }, points: { increment: 3 }, played: { increment: 1 } },
      }),
      prisma.leagueStanding.updateMany({
        where: { competitionId, registrationId: p1Id },
        data: { losses: { increment: 1 }, played: { increment: 1 } },
      }),
    ])
  } else {
    // seri
    await Promise.all([
      prisma.leagueStanding.updateMany({
        where: { competitionId, registrationId: p1Id },
        data: { draws: { increment: 1 }, points: { increment: 1 }, played: { increment: 1 } },
      }),
      prisma.leagueStanding.updateMany({
        where: { competitionId, registrationId: p2Id },
        data: { draws: { increment: 1 }, points: { increment: 1 }, played: { increment: 1 } },
      }),
    ])
  }
}

// Cek semua match di round selesai, buat bracket babak berikutnya (single elimination)
async function advanceSingleEliminationBracket(
  competitionId: string,
  currentRound: number
) {
  const allInRound = await prisma.match.findMany({
    where: { competitionId, round: currentRound },
  })

  const allFinished = allInRound.every((m) => m.status === 'FINISHED')
  if (!allFinished) return

  const winners = allInRound.map((m) => m.winnerId).filter(Boolean) as string[]
  if (winners.length < 2) {
    // Turnamen selesai — tandai kompetisi FINISHED
    await prisma.competition.update({
      where: { id: competitionId },
      data: { status: 'FINISHED' },
    })
    return
  }

  const nextRound = currentRound + 1
  const nextMatches = winners.flatMap((winnerId, i) => {
    if (i % 2 !== 0) return []
    const opponent = winners[i + 1]
    return [{
      competitionId,
      round: nextRound,
      participant1Id: winnerId,
      participant2Id: opponent ?? null,
      ...(opponent ? {} : { winnerId, status: 'FINISHED' as const }),
    }]
  })

  await prisma.match.createMany({ data: nextMatches })
}

export default async function handler(req: NextApiRequest, res: NextApiResponseServerIO) {
  if (req.method !== 'PUT') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Hanya admin yang dapat mengupdate hasil match' })

  const competitionId = String(req.query.id)
  const matchId = String(req.query.matchId)

  const { status, score1, score2, winnerId } = req.body as {
    status?: 'IN_PROGRESS' | 'FINISHED'
    score1?: number
    score2?: number
    winnerId?: string | null
  }

  try {
    const match = await prisma.match.findFirst({
      where: { id: matchId, competitionId },
      include: { competition: true },
    })

    if (!match) return res.status(404).json({ error: 'Match tidak ditemukan' })
    if (match.status === 'FINISHED') return res.status(400).json({ error: 'Match sudah selesai' })

    const updateData: Record<string, unknown> = {}
    if (status) updateData.status = status
    if (score1 !== undefined) updateData.score1 = score1
    if (score2 !== undefined) updateData.score2 = score2

    if (status === 'FINISHED') {
      // Validasi pemenang untuk single elimination (harus ada)
      if (match.competition.format === 'SINGLE_ELIMINATION' && !winnerId) {
        return res.status(400).json({ error: 'Single elimination membutuhkan pemenang' })
      }
      if (winnerId !== undefined) updateData.winnerId = winnerId
    }

    const updatedMatch = await prisma.match.update({
      where: { id: matchId },
      data: updateData,
      include: {
        participant1: { include: { user: true, team: true } },
        participant2: { include: { user: true, team: true } },
        winner: { include: { user: true, team: true } },
      },
    })

    // Update standing round robin
    if (
      status === 'FINISHED' &&
      match.competition.format === 'ROUND_ROBIN' &&
      match.participant1Id &&
      match.participant2Id
    ) {
      await updateRoundRobinStanding(
        competitionId,
        match.participant1Id,
        match.participant2Id,
        winnerId ?? null
      )
    }

    // Regenerasi bracket single elimination jika semua match round selesai
    if (status === 'FINISHED' && match.competition.format === 'SINGLE_ELIMINATION') {
      await advanceSingleEliminationBracket(competitionId, match.round)
    }

    // Auto-finish round robin jika semua match selesai
    if (status === 'FINISHED' && match.competition.format === 'ROUND_ROBIN') {
      const remaining = await prisma.match.count({
        where: { competitionId, status: { not: 'FINISHED' } },
      })
      if (remaining === 0) {
        await prisma.competition.update({ where: { id: competitionId }, data: { status: 'FINISHED' } })
      }
    }

    // Broadcast ke semua user yang sedang melihat halaman kompetisi ini
    const io = res.socket?.server?.io
    if (io) {
      io.to(`comp:${competitionId}`).emit('match-updated', updatedMatch)
    }

    // Notifikasi ke peserta match saat selesai
    if (status === 'FINISHED') {
      const p1Reg = await prisma.registration.findUnique({
        where: { id: match.participant1Id ?? '' },
        include: { user: true, team: { include: { members: true } } },
      })
      const p2Reg = await prisma.registration.findUnique({
        where: { id: match.participant2Id ?? '' },
        include: { user: true, team: { include: { members: true } } },
      })

      const getUserIds = (reg: typeof p1Reg) =>
        reg?.user ? [reg.user.id] : (reg?.team?.members.map((m) => m.id) ?? [])

      const affectedUserIds = [...getUserIds(p1Reg), ...getUserIds(p2Reg)]
      const p1Name = p1Reg?.user?.name ?? p1Reg?.team?.name ?? 'TBD'
      const p2Name = p2Reg?.user?.name ?? p2Reg?.team?.name ?? 'TBD'
      const winnerName = updatedMatch.winner?.user?.name ?? updatedMatch.winner?.team?.name ?? null

      const message = winnerName
        ? `Match ${p1Name} vs ${p2Name} selesai. Pemenang: ${winnerName}!`
        : `Match ${p1Name} vs ${p2Name} selesai dengan hasil seri.`

      await createNotifications(affectedUserIds, 'MATCH_FINISHED', message, io ?? undefined)

      // Rekam aktivitas pemenang
      if (updatedMatch.winner?.userId) {
        const winnerName = updatedMatch.winner.user?.name ?? 'Pemenang'
        await recordActivity(
          updatedMatch.winner.userId,
          'WON_MATCH',
          `${winnerName} menang melawan ${(score1 ?? 0) > (score2 ?? 0) ? p2Name : p1Name} di kompetisi`,
          competitionId
        )
      }
    }

    return res.status(200).json({ data: updatedMatch })
  } catch (error) {
    console.error('Update match error:', error)
    return res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
