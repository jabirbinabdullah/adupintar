import { notFound } from 'next/navigation'
import type { Competition, Registration, User, Team, Match, LeagueStanding } from '@prisma/client'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import CompetitionActions from './CompetitionActions'
import MatchLiveView from './MatchLiveView'
import CompetitionChat from './CompetitionChat'
import ShareResult from './ShareResult'
import InviteButton from './InviteButton'

type EnrichedRegistration = Registration & { user: User | null; team: Team | null }
type EnrichedMatch = Match & {
  participant1: EnrichedRegistration | null
  participant2: EnrichedRegistration | null
  winner: EnrichedRegistration | null
}
type EnrichedStanding = LeagueStanding & { registration: EnrichedRegistration }

const getName = (p: EnrichedRegistration | null) =>
  p?.user?.name ?? p?.team?.name ?? 'TBD'

const statusColor: Record<string, string> = {
  PENDING:     'bg-yellow-100 text-yellow-700',
  IN_PROGRESS: 'bg-green-100 text-green-700',
  FINISHED:    'bg-gray-100 text-gray-600',
}

export default async function CompetitionDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const competition = await prisma.competition.findUnique({
    where: { id: params.id },
    include: {
      registrations: { include: { user: true, team: true } },
      matches: {
        orderBy: { round: 'asc' },
        include: {
          participant1: { include: { user: true, team: true } },
          participant2: { include: { user: true, team: true } },
          winner:       { include: { user: true, team: true } },
        },
      },
      standings: {
        orderBy: { points: 'desc' },
        include: { registration: { include: { user: true, team: true } } },
      },
    },
  })

  if (!competition) notFound()

  return (
    <NavbarWrapper>
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{competition.name}</h1>
          <div className="flex gap-2 mt-2 flex-wrap">
            <span className="text-xs bg-blue-100 text-blue-700 font-medium px-2 py-0.5 rounded-full">
              {competition.type}
            </span>
            <span className="text-xs bg-orange-100 text-orange-700 font-medium px-2 py-0.5 rounded-full">
              {competition.format}
            </span>
            <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${statusColor[competition.status]}`}>
              {competition.status}
            </span>
          </div>
        </div>
        {competition.status === 'FINISHED' && (
          <ShareResult competitionId={competition.id} />
        )}
      </div>

      {competition.status === 'PENDING' && (
        <div className="bg-white border border-gray-200 rounded-xl p-5 mb-6">
          <h2 className="font-semibold text-gray-800 mb-3">
            Peserta Terdaftar ({competition.registrations.length})
          </h2>
          <ul className="space-y-1 mb-4">
            {competition.registrations.map((r) => (
              <li key={r.id} className="text-sm text-gray-700 flex items-center gap-2">
                <span className="w-1.5 h-1.5 bg-brand-500 rounded-full" />
                {getName(r)}
              </li>
            ))}
            {competition.registrations.length === 0 && (
              <li className="text-sm text-gray-400">Belum ada peserta.</li>
            )}
          </ul>
          <div className="flex items-center gap-3">
            {/* Client component handles the register button interaction */}
            <CompetitionActions competitionId={competition.id} />
            <InviteButton competitionId={competition.id} />
          </div>
        </div>
      )}

      {competition.status !== 'PENDING' && (
        <div className="space-y-6">
          <MatchLiveView
            competitionId={competition.id}
            format={competition.format}
            competitionType={competition.type}
            initialMatches={competition.matches as EnrichedMatch[]}
            initialStandings={competition.standings as EnrichedStanding[]}
          />
          <CompetitionChat competitionId={competition.id} />
        </div>
      )}
    </NavbarWrapper>
  )
}
