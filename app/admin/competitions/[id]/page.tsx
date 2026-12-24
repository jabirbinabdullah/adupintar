import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { publicMatchInclude, publicParticipantInclude } from '@/lib/publicParticipant'
import NavbarWrapper from '@/components/NavbarWrapper'
import StatusBadge from '@/components/StatusBadge'
import MatchList from '@/components/competitions/MatchList'
import BroadcastPanel from './BroadcastPanel'

export default async function AdminCompetitionDetailPage(props: {
  params: Promise<{ id: string }>
}) {
  const params = await props.params
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')
  if (session.user.role !== 'ADMIN') redirect('/')

  const competition = await prisma.competition.findUnique({
    where: { id: params.id },
    include: {
      quiz: { select: { id: true, name: true } },
      registrations: {
        include: {
          user: { select: { name: true, email: true } },
          team: { select: { name: true } },
        },
        orderBy: { createdAt: 'asc' },
      },
      matches: {
        include: publicMatchInclude,
        orderBy: [{ round: 'asc' }, { createdAt: 'asc' }],
      },
      standings: {
        include: { registration: { include: publicParticipantInclude } },
        orderBy: { points: 'desc' },
      },
    },
  })

  if (!competition) notFound()

  const totalMatches = competition.matches.length
  const finishedMatches = competition.matches.filter((m) => m.status === 'FINISHED').length

  return (
    <NavbarWrapper>
      {/* Header */}
      <div className="mb-6">
        <Link
          href="/admin/competitions"
          className="text-sm text-gray-400 hover:text-gray-600 mb-3 inline-block"
        >
          ← Kembali ke Kompetisi
        </Link>
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{competition.name}</h1>
            {competition.description && (
              <p className="text-sm text-gray-500 mt-1 max-w-xl">{competition.description}</p>
            )}
          </div>
          <div className="flex items-center gap-2 flex-shrink-0 ml-4 flex-wrap justify-end">
            {competition.status !== 'FINISHED' && (
              <Link
                href={`/admin/competitions/${competition.id}/edit`}
                className="text-sm font-medium px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg transition-colors"
              >
                Edit
              </Link>
            )}
            {/* Export XLSX */}
            <a
              href={`/api/admin/competitions/${competition.id}/export`}
              className="text-sm font-medium px-3 py-1.5 bg-green-50 hover:bg-green-100 text-green-700 rounded-lg transition-colors"
            >
              ⬇ Export XLSX
            </a>
            {/* Live Scoreboard */}
            <Link
              href={`/competitions/${competition.id}/scoreboard`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-medium px-3 py-1.5 bg-gray-950 hover:bg-gray-800 text-white rounded-lg transition-colors"
            >
              📺 Live Scoreboard
            </Link>
            <Link
              href={`/competitions/${competition.id}`}
              className="text-sm font-medium px-3 py-1.5 text-brand-600 bg-brand-50 hover:bg-brand-100 rounded-lg transition-colors"
            >
              Lihat Halaman
            </Link>
            {competition.type === 'QUIZ' && (
              <Link
                href={`/competitions/${competition.id}/anti-cheat`}
                className="text-sm font-medium px-3 py-1.5 text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
              >
                ⚠ Anti-Cheat
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Info cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
        <div className="bg-white border border-gray-200 rounded-xl p-3">
          <p className="text-xs text-gray-400 uppercase tracking-wide">Status</p>
          <div className="mt-1">
            <StatusBadge status={competition.status} />
          </div>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-3">
          <p className="text-xs text-gray-400 uppercase tracking-wide">Tipe</p>
          <p className="text-sm font-semibold text-gray-800 mt-0.5">{competition.type}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-3">
          <p className="text-xs text-gray-400 uppercase tracking-wide">Format</p>
          <p className="text-sm font-semibold text-gray-800 mt-0.5">{competition.format}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-3">
          <p className="text-xs text-gray-400 uppercase tracking-wide">Peserta</p>
          <p className="text-sm font-semibold text-gray-800 mt-0.5">
            {competition.registrations.length}
          </p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-3">
          <p className="text-xs text-gray-400 uppercase tracking-wide">Match Selesai</p>
          <p className="text-sm font-semibold text-gray-800 mt-0.5">
            {finishedMatches}/{totalMatches}
          </p>
        </div>
      </div>

      {/* Broadcast Panel — hanya untuk kompetisi aktif */}
      {competition.status === 'IN_PROGRESS' && (
        <div className="mb-6">
          <BroadcastPanel
            competitionId={competition.id}
            participantCount={competition.registrations.length}
          />
        </div>
      )}

      {competition.quiz && (
        <div className="mb-6 bg-orange-50 border border-orange-100 rounded-xl px-4 py-3 flex items-center gap-3">
          <span className="text-lg">🗂️</span>
          <div>
            <p className="text-xs text-orange-500 font-medium uppercase">Paket Kuis</p>
            <p className="text-sm font-semibold text-orange-800">{competition.quiz.name}</p>
          </div>
          <Link
            href={`/admin/quizzes/${competition.quiz.id}/edit`}
            className="ml-auto text-xs text-orange-600 hover:underline"
          >
            Edit Kuis →
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Kolom kiri: Peserta */}
        <div className="lg:col-span-1">
          <h2 className="text-base font-semibold text-gray-800 mb-3">
            Peserta
            <span className="ml-2 text-xs font-normal text-gray-400">
              ({competition.registrations.length})
            </span>
          </h2>
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            {competition.registrations.length === 0 ? (
              <p className="px-4 py-6 text-sm text-gray-400 text-center">Belum ada peserta.</p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {competition.registrations.map((reg, idx) => {
                  const name = reg.user?.name ?? reg.team?.name ?? '?'
                  const sub = reg.user ? (reg.user.email ?? '') : `Tim · ${reg.teamId?.slice(0, 6)}`
                  return (
                    <li key={reg.id} className="flex items-center gap-3 px-4 py-2.5">
                      <span className="text-xs text-gray-400 w-5 text-right">{idx + 1}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 truncate">{name}</p>
                        <p className="text-xs text-gray-400 truncate">{sub}</p>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          {/* Klasemen (Round Robin & Swiss — sama-sama pakai LeagueStanding) */}
          {(competition.format === 'ROUND_ROBIN' || competition.format === 'SWISS') &&
            competition.standings.length > 0 && (
              <div className="mt-6">
                <h2 className="text-base font-semibold text-gray-800 mb-3">Klasemen</h2>
                <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-50 text-gray-400 uppercase border-b border-gray-100">
                      <tr>
                        <th className="px-3 py-2 text-left">#</th>
                        <th className="px-3 py-2 text-left">Nama</th>
                        <th className="px-3 py-2 text-center">M</th>
                        <th className="px-3 py-2 text-center">W</th>
                        <th className="px-3 py-2 text-center">D</th>
                        <th className="px-3 py-2 text-center">L</th>
                        <th className="px-3 py-2 text-center font-bold text-gray-600">Pts</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {competition.standings.map((s, idx) => {
                        const name = s.registration.user?.name ?? s.registration.team?.name ?? '?'
                        return (
                          <tr key={s.id} className={idx === 0 ? 'bg-yellow-50' : ''}>
                            <td className="px-3 py-2 text-gray-400">{idx + 1}</td>
                            <td className="px-3 py-2 font-medium text-gray-900 truncate max-w-[80px]">
                              {name}
                            </td>
                            <td className="px-3 py-2 text-center text-gray-600">{s.played}</td>
                            <td className="px-3 py-2 text-center text-green-600">{s.wins}</td>
                            <td className="px-3 py-2 text-center text-gray-500">{s.draws}</td>
                            <td className="px-3 py-2 text-center text-red-400">{s.losses}</td>
                            <td className="px-3 py-2 text-center font-bold text-gray-900">
                              {s.points}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
        </div>

        {/* Kolom kanan: Match per Round */}
        <div className="lg:col-span-2">
          <h2 className="text-base font-semibold text-gray-800 mb-3">Match</h2>

          <MatchList competition={competition} />
        </div>
      </div>
    </NavbarWrapper>
  )
}
