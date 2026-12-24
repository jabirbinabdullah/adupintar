import { notFound } from 'next/navigation'
import prisma from '@/lib/prisma'
import { publicMatchInclude, publicParticipantInclude } from '@/lib/publicParticipant'
import { organizerTeamSelect, resolveBranding } from '@/lib/subscription'
import ScoreboardClient from './ScoreboardClient'

// Halaman ini tidak pakai NavbarWrapper — full screen untuk proyektor/display
export const metadata = { title: 'Live Scoreboard — Adu Pintar' }

export default async function ScoreboardPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const competition = await prisma.competition.findUnique({
    where: { id: params.id },
    include: {
      organizerTeam: { select: organizerTeamSelect },
      matches: {
        orderBy: [{ round: 'asc' }, { createdAt: 'asc' }],
        include: publicMatchInclude,
      },
      standings: {
        orderBy: { points: 'desc' },
        include: { registration: { include: publicParticipantInclude } },
      },
    },
  })

  if (!competition) notFound()

  // Serialisasi untuk client component
  const serializeMatch = (m: (typeof competition.matches)[0]) => ({
    id: m.id,
    round: m.round,
    bracket: m.bracket,
    status: m.status,
    score1: m.score1,
    score2: m.score2,
    winnerId: m.winnerId,
    participant1: m.participant1
      ? {
          user: m.participant1.user
            ? { name: m.participant1.user.name, avatarUrl: m.participant1.user.avatarUrl }
            : null,
          team: m.participant1.team ? { name: m.participant1.team.name } : null,
        }
      : null,
    participant2: m.participant2
      ? {
          user: m.participant2.user
            ? { name: m.participant2.user.name, avatarUrl: m.participant2.user.avatarUrl }
            : null,
          team: m.participant2.team ? { name: m.participant2.team.name } : null,
        }
      : null,
    winner: m.winner
      ? {
          user: m.winner.user
            ? { name: m.winner.user.name, avatarUrl: m.winner.user.avatarUrl }
            : null,
          team: m.winner.team ? { name: m.winner.team.name } : null,
        }
      : null,
  })

  const serializeStanding = (s: (typeof competition.standings)[0]) => ({
    id: s.id,
    played: s.played,
    wins: s.wins,
    draws: s.draws,
    losses: s.losses,
    points: s.points,
    registration: {
      user: s.registration.user
        ? { name: s.registration.user.name, avatarUrl: s.registration.user.avatarUrl }
        : null,
      team: s.registration.team ? { name: s.registration.team.name } : null,
    },
  })

  return (
    <ScoreboardClient
      competitionId={competition.id}
      competitionName={competition.name}
      branding={resolveBranding(competition)}
      format={competition.format}
      initialMatches={competition.matches.map(serializeMatch)}
      initialStandings={competition.standings.map(serializeStanding)}
    />
  )
}
