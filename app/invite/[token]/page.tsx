import { notFound } from 'next/navigation'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import StatusBadge from '@/components/StatusBadge'
import { Trophy } from '@/components/icons'
import AcceptInviteButton from './AcceptInviteButton'

export default async function InvitePage(props: { params: Promise<{ token: string }> }) {
  const params = await props.params
  const invitation = await prisma.invitation.findUnique({
    where: { token: params.token },
    include: {
      competition: true,
      invitedBy: true,
    },
  })

  if (!invitation) notFound()

  const isExpired = invitation.status === 'EXPIRED' || new Date() > invitation.expiresAt
  const isUsed = invitation.status === 'ACCEPTED'
  const isCompetitionClosed = invitation.competition.status !== 'PENDING'

  const typeLabel: Record<string, string> = {
    INDIVIDUAL: 'Perorangan',
    TEAM: 'Tim',
    QUIZ: 'Turnamen Kuis',
  }
  const formatLabel: Record<string, string> = {
    SINGLE_ELIMINATION: 'Sistem Gugur',
    ROUND_ROBIN: 'Round Robin',
    HYBRID: 'Hybrid',
    DOUBLE_ELIMINATION: 'Double Elimination',
    SWISS: 'Swiss',
  }

  return (
    <NavbarWrapper>
      <div className="max-w-lg mx-auto py-10">
        <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="bg-gradient-to-r from-indigo-500 to-purple-600 px-6 py-8 text-center">
            <Trophy className="w-10 h-10 mx-auto mb-2 text-white" />
            <h1 className="text-2xl font-bold text-white">Undangan Kompetisi</h1>
            <p className="text-indigo-100 mt-1 text-sm">Adu Pintar</p>
          </div>

          <div className="px-6 py-6">
            <p className="text-gray-600 text-sm mb-4">
              <span className="font-semibold text-gray-900">{invitation.invitedBy.name}</span>{' '}
              mengundang Anda untuk bergabung:
            </p>

            <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 mb-6">
              <h2 className="text-lg font-bold text-gray-900 mb-2">
                {invitation.competition.name}
              </h2>
              {invitation.competition.description && (
                <p className="text-sm text-gray-600 mb-3">{invitation.competition.description}</p>
              )}
              <div className="flex gap-2 flex-wrap">
                <StatusBadge
                  status={invitation.competition.type}
                  label={typeLabel[invitation.competition.type] ?? invitation.competition.type}
                  className="font-medium"
                />
                <StatusBadge
                  status={invitation.competition.format}
                  label={
                    formatLabel[invitation.competition.format] ?? invitation.competition.format
                  }
                  className="font-medium"
                />
              </div>
            </div>

            {isUsed && (
              <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 text-center">
                <p className="text-gray-500 text-sm font-medium">Undangan ini sudah digunakan.</p>
              </div>
            )}

            {!isUsed && isExpired && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-center">
                <p className="text-red-600 text-sm font-medium">Undangan ini telah kedaluwarsa.</p>
              </div>
            )}

            {!isUsed && !isExpired && isCompetitionClosed && (
              <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4 text-center">
                <p className="text-yellow-700 text-sm font-medium">
                  Kompetisi ini sudah dimulai atau selesai, pendaftaran ditutup.
                </p>
              </div>
            )}

            {!isUsed && !isExpired && !isCompetitionClosed && (
              <AcceptInviteButton token={params.token} competitionId={invitation.competition.id} />
            )}

            <p className="text-xs text-gray-400 mt-4 text-center">
              Berlaku hingga{' '}
              {new Date(invitation.expiresAt).toLocaleDateString('id-ID', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </p>
          </div>
        </div>
      </div>
    </NavbarWrapper>
  )
}
