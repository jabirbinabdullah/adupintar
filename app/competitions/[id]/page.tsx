import { notFound } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { organizerTeamSelect, resolveBranding } from '@/lib/subscription'
import {
  participantName,
  publicMatchInclude,
  publicParticipantInclude,
} from '@/lib/publicParticipant'
import OrganizerBanner from '@/components/competitions/OrganizerBanner'
import NavbarWrapper from '@/components/NavbarWrapper'
import StatusBadge from '@/components/StatusBadge'
import CompetitionActions from './CompetitionActions'
import MatchLiveView from './MatchLiveView'
import CompetitionChat from './CompetitionChat'
import ShareResult from './ShareResult'
import InviteButton from './InviteButton'

export default async function CompetitionDetailPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const competition = await prisma.competition.findUnique({
    where: { id: params.id },
    include: {
      organizerTeam: { select: { ...organizerTeamSelect, leaderId: true } },
      registrations: { include: publicParticipantInclude },
      matches: {
        orderBy: { round: 'asc' },
        include: publicMatchInclude,
      },
      standings: {
        orderBy: { points: 'desc' },
        include: { registration: { include: publicParticipantInclude } },
      },
    },
  })

  if (!competition) notFound()

  const session = await getServerSession(authOptions)
  const canManage =
    session?.user.role === 'ADMIN' ||
    (!!session && competition.organizerTeam?.leaderId === session.user.id)
  const branding = resolveBranding(competition)

  return (
    <NavbarWrapper>
      {branding && <OrganizerBanner branding={branding} />}
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{competition.name}</h1>
          <div className="flex gap-2 mt-2 flex-wrap">
            <StatusBadge status={competition.type} className="font-medium" />
            <StatusBadge status={competition.format} className="font-medium" />
            <StatusBadge status={competition.status} className="font-medium" />
          </div>
        </div>
        {competition.status === 'FINISHED' && <ShareResult competitionId={competition.id} />}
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
                {participantName(r)}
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
            canManage={canManage}
            format={competition.format}
            competitionType={competition.type}
            initialMatches={competition.matches}
            initialStandings={competition.standings}
          />
          <CompetitionChat competitionId={competition.id} />
        </div>
      )}
    </NavbarWrapper>
  )
}
