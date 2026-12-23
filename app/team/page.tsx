import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import CompetitionCard from '@/components/CompetitionCard'
import StatusBadge from '@/components/StatusBadge'
import CreateTeamForm from '@/app/profile/CreateTeamForm'
import {
  DEFAULT_BRAND_COLOR,
  FREE_MONTHLY_COMPETITION_LIMIT,
  ORGANIZER_PRICE_IDR,
  displayStatus,
  getCompetitionQuota,
  isOrganizerActive,
} from '@/lib/subscription'
import BrandingForm from './BrandingForm'

const dateFormat = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Asia/Jakarta',
})

const statusLabel = { ACTIVE: 'Aktif', EXPIRED: 'Berakhir', CANCELED: 'Dibatalkan' }

export default async function TeamPage() {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      team: {
        select: {
          id: true,
          name: true,
          leaderId: true,
          brandName: true,
          brandColor: true,
          subscription: true,
          organizedCompetitions: {
            orderBy: { createdAt: 'desc' },
            include: { _count: { select: { registrations: true } } },
          },
        },
      },
    },
  })
  const team = user?.team

  if (!team) {
    return (
      <NavbarWrapper>
        <h1 className="text-2xl font-bold text-gray-900 mb-1">Tim</h1>
        <p className="text-sm text-gray-500 mb-6">
          Buat tim dulu untuk mulai menyelenggarakan kompetisi.
        </p>
        <div className="bg-white border border-gray-200 rounded-xl p-6 max-w-lg">
          <CreateTeamForm />
        </div>
      </NavbarWrapper>
    )
  }

  const isLeader = team.leaderId === session.user.id
  const organizer = isOrganizerActive(team.subscription)
  const quota = await getCompetitionQuota(team.id, team.subscription)
  const quotaFull = quota.remaining === 0
  const paidPlan = team.subscription?.plan === 'ORGANIZER' ? team.subscription : null

  return (
    <NavbarWrapper>
      <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{team.name}</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {isLeader ? 'Anda ketua tim ini' : 'Anda anggota tim ini'}
          </p>
        </div>
        {isLeader && (
          <div className="flex items-center gap-2 flex-wrap">
            {organizer && (
              <a
                href="/api/teams/competitions/export"
                download
                className="px-4 py-2 border border-gray-300 hover:bg-gray-50 text-gray-700 text-sm font-semibold rounded-lg transition-colors"
              >
                Unduh Rekap
              </a>
            )}
            {quotaFull ? (
              <span className="px-4 py-2 bg-gray-100 text-gray-500 text-sm font-semibold rounded-lg">
                Kuota bulan ini habis
              </span>
            ) : (
              <Link
                href="/team/competitions/new"
                className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                Buat Kompetisi
              </Link>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
        <section className="bg-white border border-gray-200 rounded-2xl p-5">
          <h2 className="text-sm font-medium text-gray-500">Langganan</h2>
          <div className="flex items-center gap-2 mt-2">
            <p className="text-2xl font-bold text-gray-900">{organizer ? 'Organizer' : 'Gratis'}</p>
            {paidPlan && (
              <StatusBadge
                status={displayStatus(paidPlan)}
                label={statusLabel[displayStatus(paidPlan)]}
              />
            )}
          </div>
          {paidPlan?.periodEnd && (
            <p className="text-sm text-gray-600 mt-2">
              {organizer ? 'Berlaku sampai' : 'Terakhir berlaku sampai'}{' '}
              {dateFormat.format(paidPlan.periodEnd)}
            </p>
          )}
          {!organizer && (
            <p className="text-sm text-gray-600 mt-2">
              Langganan Organizer Rp {ORGANIZER_PRICE_IDR.toLocaleString('id-ID')}/bulan: kompetisi
              tanpa batas, export lanjutan, branding tim, dan ruang sponsor. Hubungi admin Adu
              Pintar untuk berlangganan.
            </p>
          )}
        </section>

        <section className="bg-white border border-gray-200 rounded-2xl p-5">
          <h2 className="text-sm font-medium text-gray-500">Kuota kompetisi bulan ini</h2>
          {quota.limit === null ? (
            <>
              <p className="text-2xl font-bold text-gray-900 mt-2">Tanpa batas</p>
              <p className="text-sm text-gray-600 mt-2">{quota.used} kompetisi dibuat bulan ini.</p>
            </>
          ) : (
            <>
              <p className="text-2xl font-bold text-gray-900 mt-2">
                Sisa {quota.remaining} dari {quota.limit}
              </p>
              <div className="w-full bg-gray-100 rounded-full h-2 mt-3">
                <div
                  className={`h-2 rounded-full ${quotaFull ? 'bg-red-500' : 'bg-brand-500'}`}
                  style={{ width: `${Math.min(100, (quota.used / quota.limit) * 100)}%` }}
                />
              </div>
              <p className="text-sm text-gray-600 mt-3">
                Kembali penuh {dateFormat.format(quota.resetsAt)}. Semua kompetisi yang dibuat bulan
                ini dihitung, termasuk yang sudah selesai.
              </p>
            </>
          )}
        </section>
      </div>

      <section className="mb-8">
        <h2 className="text-lg font-bold text-gray-900 mb-4">Kompetisi Tim</h2>
        {team.organizedCompetitions.length === 0 ? (
          <p className="text-sm text-gray-500">
            Belum ada kompetisi.
            {isLeader &&
              !organizer &&
              ` Tier gratis bisa membuat ${FREE_MONTHLY_COMPETITION_LIMIT} kompetisi per bulan.`}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {team.organizedCompetitions.map((comp) => (
              <CompetitionCard
                key={comp.id}
                id={comp.id}
                name={comp.name}
                description={comp.description}
                posterUrl={comp.posterUrl}
                type={comp.type}
                format={comp.format}
                status={comp.status}
                participantCount={comp._count.registrations}
                href={isLeader ? `/team/competitions/${comp.id}` : undefined}
              />
            ))}
          </div>
        )}
      </section>

      {isLeader && organizer && (
        <section className="bg-white border border-gray-200 rounded-xl p-6 max-w-lg">
          <h2 className="text-lg font-bold text-gray-900">Branding Tim</h2>
          <p className="text-sm text-gray-500 mt-1 mb-4">
            Tampil di halaman kompetisi, scoreboard, dan file export. Logo memakai foto tim yang
            bisa diganti di{' '}
            <Link href="/profile" className="text-brand-600 hover:underline">
              profil
            </Link>
            .
          </p>
          <BrandingForm
            teamName={team.name}
            initialName={team.brandName ?? ''}
            initialColor={team.brandColor ?? DEFAULT_BRAND_COLOR}
          />
        </section>
      )}
    </NavbarWrapper>
  )
}
