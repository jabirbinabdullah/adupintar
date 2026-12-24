import type { NextApiRequest } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { canManageCompetition } from '@/lib/competitionAccess'
import { updateMatchSchema } from '@/lib/schemas'
import type { NextApiResponseServerIO } from '../../../socket'
import { createNotifications } from '@/lib/notifications'
import { recordActivity } from '@/lib/activity'
import { publicMatchInclude } from '@/lib/publicParticipant'
import { advanceDoubleElimination } from '@/lib/doubleElimination'
import { advanceSwiss } from '@/lib/swissSystem'

// Kalkulasi ulang standing (LeagueStanding) setelah match selesai — dipakai ROUND_ROBIN & SWISS,
// keduanya reuse model standing poin yang sama (menang 3, seri 1, kalah 0).
async function updatePointsStanding(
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

// Balikkan standing (untuk koreksi hasil) — ROUND_ROBIN & SWISS
async function reversePointsStanding(
  competitionId: string,
  p1Id: string,
  p2Id: string,
  oldWinnerId: string | null
) {
  if (oldWinnerId === p1Id) {
    await Promise.all([
      prisma.leagueStanding.updateMany({
        where: { competitionId, registrationId: p1Id },
        data: { wins: { decrement: 1 }, points: { decrement: 3 }, played: { decrement: 1 } },
      }),
      prisma.leagueStanding.updateMany({
        where: { competitionId, registrationId: p2Id },
        data: { losses: { decrement: 1 }, played: { decrement: 1 } },
      }),
    ])
  } else if (oldWinnerId === p2Id) {
    await Promise.all([
      prisma.leagueStanding.updateMany({
        where: { competitionId, registrationId: p2Id },
        data: { wins: { decrement: 1 }, points: { decrement: 3 }, played: { decrement: 1 } },
      }),
      prisma.leagueStanding.updateMany({
        where: { competitionId, registrationId: p1Id },
        data: { losses: { decrement: 1 }, played: { decrement: 1 } },
      }),
    ])
  } else {
    // seri
    await Promise.all([
      prisma.leagueStanding.updateMany({
        where: { competitionId, registrationId: p1Id },
        data: { draws: { decrement: 1 }, points: { decrement: 1 }, played: { decrement: 1 } },
      }),
      prisma.leagueStanding.updateMany({
        where: { competitionId, registrationId: p2Id },
        data: { draws: { decrement: 1 }, points: { decrement: 1 }, played: { decrement: 1 } },
      }),
    ])
  }
}

// Cek semua match di round selesai, buat bracket babak berikutnya (single elimination)
async function advanceSingleEliminationBracket(competitionId: string, currentRound: number) {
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

  // Jangan buat ulang jika sudah ada match di round berikutnya
  const existingNext = await prisma.match.count({
    where: { competitionId, round: nextRound },
  })
  if (existingNext > 0) return

  const nextMatches = winners.flatMap((winnerId, i) => {
    if (i % 2 !== 0) return []
    const opponent = winners[i + 1]
    return [
      {
        competitionId,
        round: nextRound,
        participant1Id: winnerId,
        participant2Id: opponent ?? null,
        ...(opponent ? {} : { winnerId, status: 'FINISHED' as const }),
      },
    ]
  })

  await prisma.match.createMany({ data: nextMatches })
}

// Regenerasi bracket double elimination (winners/losers/grand final) via lib/doubleElimination.ts
async function advanceDoubleEliminationBracket(competitionId: string) {
  const existing = await prisma.match.findMany({
    where: { competitionId },
    select: {
      round: true,
      bracket: true,
      participant1Id: true,
      participant2Id: true,
      winnerId: true,
      status: true,
    },
  })

  const { newMatches, tournamentFinished } = advanceDoubleElimination(existing)

  if (newMatches.length > 0) {
    await prisma.match.createMany({
      data: newMatches.map((m) => ({ ...m, competitionId })),
    })
  }

  if (tournamentFinished) {
    await prisma.competition.update({
      where: { id: competitionId },
      data: { status: 'FINISHED' },
    })
  }
}

// Regenerasi ronde Swiss berikutnya via lib/swissSystem.ts — jumlah peserta dihitung dari
// ronde 1 (semua peserta pasti main di ronde 1, termasuk yang dapat bye).
async function advanceSwissBracket(competitionId: string) {
  const existing = await prisma.match.findMany({
    where: { competitionId },
    select: {
      round: true,
      participant1Id: true,
      participant2Id: true,
      winnerId: true,
      status: true,
    },
  })

  const participantCount = new Set(
    existing
      .filter((m) => m.round === 1)
      .flatMap((m) => [m.participant1Id, m.participant2Id])
      .filter((id): id is string => !!id)
  ).size

  const { newMatches, tournamentFinished } = advanceSwiss(existing, participantCount)

  if (newMatches.length > 0) {
    await prisma.match.createMany({
      data: newMatches.map((m) => ({ ...m, competitionId })),
    })

    // Bye otomatis menang — tidak lewat handler PUT biasa, poinnya dikreditkan manual di sini.
    for (const m of newMatches) {
      if (m.status === 'FINISHED' && m.winnerId) {
        await prisma.leagueStanding.updateMany({
          where: { competitionId, registrationId: m.winnerId },
          data: { wins: { increment: 1 }, points: { increment: 3 }, played: { increment: 1 } },
        })
      }
    }
  }

  if (tournamentFinished) {
    await prisma.competition.update({
      where: { id: competitionId },
      data: { status: 'FINISHED' },
    })
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponseServerIO) {
  if (req.method !== 'PUT') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const competitionId = String(req.query.id)
  const matchId = String(req.query.matchId)
  if (!(await canManageCompetition(session.user, competitionId))) {
    return res.status(403).json({ error: 'Hanya penyelenggara yang dapat mengupdate hasil match' })
  }

  const parsed = updateMatchSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })
  const { status, score1, score2, winnerId, scheduledAt, force } = parsed.data

  try {
    const match = await prisma.match.findFirst({
      where: { id: matchId, competitionId },
      include: { competition: true },
    })

    if (!match) return res.status(404).json({ error: 'Match tidak ditemukan' })

    // Tanpa ini, ID registrasi dari kompetisi lain bisa dipasang sebagai pemenang.
    if (winnerId && winnerId !== match.participant1Id && winnerId !== match.participant2Id) {
      return res.status(400).json({ error: 'Pemenang harus salah satu peserta match ini' })
    }

    // Blokir edit match selesai kecuali admin memaksa (force override)
    if (match.status === 'FINISHED' && !force) {
      return res
        .status(400)
        .json({ error: 'Match sudah selesai. Gunakan force override untuk koreksi.' })
    }

    // Jika ini override (force=true pada match FINISHED), balikkan standing lama dulu
    const isOverride = match.status === 'FINISHED' && force === true
    if (
      isOverride &&
      (match.competition.format === 'ROUND_ROBIN' || match.competition.format === 'SWISS') &&
      match.participant1Id &&
      match.participant2Id
    ) {
      await reversePointsStanding(
        competitionId,
        match.participant1Id,
        match.participant2Id,
        match.winnerId
      )
    }

    const updateData: Record<string, unknown> = {}
    if (status) updateData.status = status
    if (score1 !== undefined) updateData.score1 = score1
    if (score2 !== undefined) updateData.score2 = score2
    if (scheduledAt !== undefined)
      updateData.scheduledAt = scheduledAt ? new Date(scheduledAt) : null

    if (status === 'FINISHED') {
      if (
        (match.competition.format === 'SINGLE_ELIMINATION' ||
          match.competition.format === 'DOUBLE_ELIMINATION') &&
        !winnerId
      ) {
        return res.status(400).json({ error: 'Format eliminasi membutuhkan pemenang' })
      }
      if (winnerId !== undefined) updateData.winnerId = winnerId
    }

    // Jika hanya update jadwal (tidak ada status), langsung simpan
    if (!status && scheduledAt !== undefined) {
      const updatedMatch = await prisma.match.update({
        where: { id: matchId },
        data: updateData,
      })

      // Kirim notifikasi jadwal ke kedua peserta
      const fullMatch = await prisma.match.findUnique({
        where: { id: matchId },
        include: {
          participant1: { include: { user: true, team: { include: { members: true } } } },
          participant2: { include: { user: true, team: { include: { members: true } } } },
          competition: true,
        },
      })

      if (fullMatch && scheduledAt) {
        const getUserIds = (reg: typeof fullMatch.participant1) =>
          reg?.user ? [reg.user.id] : (reg?.team?.members.map((m) => m.id) ?? [])
        const userIds = [
          ...getUserIds(fullMatch.participant1),
          ...getUserIds(fullMatch.participant2),
        ]
        const p1Name =
          fullMatch.participant1?.user?.name ?? fullMatch.participant1?.team?.name ?? 'TBD'
        const p2Name =
          fullMatch.participant2?.user?.name ?? fullMatch.participant2?.team?.name ?? 'TBD'
        const tgl = new Date(scheduledAt).toLocaleString('id-ID', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
        const io = res.socket?.server?.io
        await createNotifications(
          userIds,
          'MATCH_SCHEDULED',
          `Match ${p1Name} vs ${p2Name} di kompetisi "${fullMatch.competition.name}" dijadwalkan pada ${tgl}.`,
          io
        )
      }

      return res.status(200).json({ data: updatedMatch })
    }

    const updatedMatch = await prisma.match.update({
      where: { id: matchId },
      data: updateData,
      include: publicMatchInclude,
    })

    // Update standing (ROUND_ROBIN & SWISS reuse model LeagueStanding yang sama)
    if (
      status === 'FINISHED' &&
      (match.competition.format === 'ROUND_ROBIN' || match.competition.format === 'SWISS') &&
      match.participant1Id &&
      match.participant2Id
    ) {
      await updatePointsStanding(
        competitionId,
        match.participant1Id,
        match.participant2Id,
        winnerId ?? null
      )
    }

    // Regenerasi bracket single elimination jika semua match round selesai
    if (status === 'FINISHED' && match.competition.format === 'SINGLE_ELIMINATION' && !isOverride) {
      await advanceSingleEliminationBracket(competitionId, match.round)
    }

    // Regenerasi bracket double elimination (winners/losers/grand final)
    if (status === 'FINISHED' && match.competition.format === 'DOUBLE_ELIMINATION' && !isOverride) {
      await advanceDoubleEliminationBracket(competitionId)
    }

    // Regenerasi ronde Swiss berikutnya (atau selesaikan kompetisi) begitu ronde saat ini tuntas
    if (status === 'FINISHED' && match.competition.format === 'SWISS' && !isOverride) {
      await advanceSwissBracket(competitionId)
    }

    // Auto-finish round robin jika semua match selesai
    if (status === 'FINISHED' && match.competition.format === 'ROUND_ROBIN') {
      const remaining = await prisma.match.count({
        where: { competitionId, status: { not: 'FINISHED' } },
      })
      if (remaining === 0) {
        await prisma.competition.update({
          where: { id: competitionId },
          data: { status: 'FINISHED' },
        })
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

      const prefix = isOverride ? '[Koreksi] ' : ''
      const message = winnerName
        ? `${prefix}Match ${p1Name} vs ${p2Name} selesai. Pemenang: ${winnerName}!`
        : `${prefix}Match ${p1Name} vs ${p2Name} selesai dengan hasil seri.`

      await createNotifications(affectedUserIds, 'MATCH_FINISHED', message, io ?? undefined)

      if (!isOverride && updatedMatch.winner?.userId) {
        const wName = updatedMatch.winner.user?.name ?? 'Pemenang'
        await recordActivity(
          updatedMatch.winner.userId,
          'WON_MATCH',
          `${wName} menang melawan ${(score1 ?? 0) > (score2 ?? 0) ? p2Name : p1Name} di kompetisi`,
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
