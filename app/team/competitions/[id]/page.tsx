import { getServerSession } from 'next-auth'
import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import StatusBadge from '@/components/StatusBadge'
import CompetitionLifecycleActions from '@/components/competitions/CompetitionLifecycleActions'
import MatchList from '@/components/competitions/MatchList'
import InviteButton from '@/app/competitions/[id]/InviteButton'
import { canManageCompetition } from '@/lib/competitionAccess'
import {
  participantName,
  publicMatchInclude,
  publicParticipantInclude,
} from '@/lib/publicParticipant'
import { isOrganizerActive } from '@/lib/subscription'
import SponsorForm from './SponsorForm'

export default async function ManageTeamCompetitionPage(props: {
  params: Promise<{ id: string }>
}) {
  const { id } = await props.params
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')
  if (!(await canManageCompetition(session.user, id))) notFound()

  const competition = await prisma.competition.findUnique({
    where: { id },
    include: {
      organizerTeam: { select: { subscription: true } },
      registrations: { include: publicParticipantInclude, orderBy: { createdAt: 'asc' } },
      matches: { include: publicMatchInclude, orderBy: [{ round: 'asc' }, { createdAt: 'asc' }] },
    },
  })
  if (!competition) notFound()
  // Kompetisi platform dikelola di area admin.
  if (!competition.organizerTeam) redirect(`/admin/competitions/${id}`)

  const organizer = isOrganizerActive(competition.organizerTeam.subscription)

  return (
    <NavbarWrapper>
      <Link
        href="/team"
        className="text-sm text-gray-500 hover:text-gray-700 mb-3 inline-block transition-colors"
      >
        ← Kembali ke Tim
      </Link>
      <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{competition.name}</h1>
          <div className="flex gap-2 mt-2 flex-wrap">
            <StatusBadge status={competition.type} />
            <StatusBadge status={competition.format} />
            <StatusBadge status={competition.status} />
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {/* Unduhan file, bukan navigasi — pakai <a> biasa */}
          <a
            href={`/api/competitions/${id}/export`}
            className="text-xs font-semibold text-green-700 bg-green-50 hover:bg-green-100 px-3 py-1.5 rounded-lg transition-colors"
          >
            Export XLSX
          </a>
          <Link
            href={`/competitions/${id}/scoreboard`}
            target="_blank"
            className="text-xs font-semibold text-white bg-gray-900 hover:bg-gray-700 px-3 py-1.5 rounded-lg transition-colors"
          >
            Scoreboard
          </Link>
          {competition.type === 'QUIZ' && (
            <Link
              href={`/competitions/${id}/anti-cheat`}
              className="text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 px-3 py-1.5 rounded-lg transition-colors"
            >
              ⚠ Anti-Cheat
            </Link>
          )}
          <CompetitionLifecycleActions competitionId={id} status={competition.status} area="team" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-6">
          <section>
            <h2 className="text-base font-semibold text-gray-800 mb-3">
              Peserta ({competition.registrations.length})
            </h2>
            <div className="bg-white border border-gray-200 rounded-xl p-4">
              {competition.registrations.length === 0 ? (
                <p className="text-sm text-gray-500">
                  Belum ada peserta. Bagikan halaman kompetisi atau undang lewat email.
                </p>
              ) : (
                <ol className="space-y-1.5 text-sm text-gray-800 list-decimal list-inside">
                  {competition.registrations.map((r) => (
                    <li key={r.id} className="truncate">
                      {participantName(r)}
                    </li>
                  ))}
                </ol>
              )}
              {competition.status === 'PENDING' && (
                <div className="mt-4">
                  <InviteButton competitionId={id} />
                </div>
              )}
            </div>
          </section>

          <section>
            <h2 className="text-base font-semibold text-gray-800 mb-3">Sponsor Utama</h2>
            <div className="bg-white border border-gray-200 rounded-xl p-4">
              {organizer ? (
                <SponsorForm
                  competitionId={id}
                  initialName={competition.sponsorName ?? ''}
                  initialUrl={competition.sponsorUrl ?? ''}
                  initialLogoUrl={competition.sponsorLogoUrl}
                />
              ) : (
                <p className="text-sm text-gray-500">
                  Khusus langganan Organizer.
                  {competition.sponsorName &&
                    ` Sponsor "${competition.sponsorName}" tersimpan dan tampil lagi setelah langganan diperpanjang.`}
                </p>
              )}
            </div>
          </section>
        </div>

        <section className="lg:col-span-2">
          <h2 className="text-base font-semibold text-gray-800 mb-3">Match</h2>
          <MatchList competition={competition} />
        </section>
      </div>
    </NavbarWrapper>
  )
}
