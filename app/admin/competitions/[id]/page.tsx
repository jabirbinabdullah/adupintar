import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import MatchResultEditor from './MatchResultEditor'
import BroadcastPanel from './BroadcastPanel'

const statusColor: Record<string, string> = {
  PENDING: 'bg-yellow-100 text-yellow-700',
  IN_PROGRESS: 'bg-green-100 text-green-700',
  FINISHED: 'bg-gray-100 text-gray-600',
}

const matchStatusColor: Record<string, string> = {
  PENDING: 'bg-gray-100 text-gray-500',
  IN_PROGRESS: 'bg-blue-100 text-blue-700',
  FINISHED: 'bg-green-100 text-green-700',
}

function participantLabel(
  reg: { user: { name: string } | null; team: { name: string } | null } | null
) {
  if (!reg) return <span className="text-gray-400 italic">BYE</span>
  const name = reg.user?.name ?? reg.team?.name ?? '?'
  return <span>{name}</span>
}

export default async function AdminCompetitionDetailPage({ params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')
  if (session.user.role !== 'ADMIN') redirect('/')

  const competition = await prisma.competition.findUnique({
    where: { id: params.id },
    include: {
      quiz: { select: { id: true, name: true } },
      registrations: {
        include: { user: true, team: true },
        orderBy: { createdAt: 'asc' },
      },
      matches: {
        include: {
          participant1: { include: { user: true, team: true } },
          participant2: { include: { user: true, team: true } },
          winner: { include: { user: true, team: true } },
        },
        orderBy: [{ round: 'asc' }, { createdAt: 'asc' }],
      },
      standings: {
        include: { registration: { include: { user: true, team: true } } },
        orderBy: { points: 'desc' },
      },
    },
  })

  if (!competition) notFound()

  // Kelompokkan match per round
  const matchesByRound = competition.matches.reduce<Record<number, typeof competition.matches>>(
    (acc, m) => {
      if (!acc[m.round]) acc[m.round] = []
      acc[m.round].push(m)
      return acc
    },
    {}
  )
  const rounds = Object.keys(matchesByRound)
    .map(Number)
    .sort((a, b) => a - b)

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
          </div>
        </div>
      </div>

      {/* Info cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
        <div className="bg-white border border-gray-200 rounded-xl p-3">
          <p className="text-xs text-gray-400 uppercase tracking-wide">Status</p>
          <span
            className={`text-xs font-semibold px-2 py-0.5 rounded-full mt-1 inline-block ${statusColor[competition.status]}`}
          >
            {competition.status}
          </span>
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

          {/* Klasemen (Round Robin) */}
          {competition.format === 'ROUND_ROBIN' && competition.standings.length > 0 && (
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

          {rounds.length === 0 ? (
            <div className="bg-white border border-gray-200 rounded-xl px-4 py-8 text-center">
              <p className="text-sm text-gray-400">
                {competition.status === 'PENDING'
                  ? 'Kompetisi belum dimulai. Match akan dibuat otomatis saat kompetisi dimulai.'
                  : 'Belum ada match.'}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {rounds.map((round) => (
                <div key={round}>
                  <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                    {competition.format === 'SINGLE_ELIMINATION'
                      ? `Babak ${round}`
                      : `Ronde ${round}`}
                  </h3>
                  <div className="space-y-2">
                    {matchesByRound[round].map((match) => {
                      const p1Name =
                        match.participant1?.user?.name ?? match.participant1?.team?.name ?? 'BYE'
                      const p2Name =
                        match.participant2?.user?.name ?? match.participant2?.team?.name ?? 'BYE'
                      return (
                        <div
                          key={match.id}
                          className="bg-white border border-gray-200 rounded-xl px-4 py-3 space-y-2"
                        >
                          <div className="flex items-center gap-3 flex-wrap">
                            {/* Status badge */}
                            <span
                              className={`text-xs font-medium px-2 py-0.5 rounded-full flex-shrink-0 ${matchStatusColor[match.status]}`}
                            >
                              {match.status}
                            </span>

                            {/* Peserta & Skor */}
                            <div className="flex-1 flex items-center gap-2 min-w-0">
                              <span
                                className={`text-sm font-medium truncate ${match.winnerId === match.participant1?.id ? 'text-green-700' : 'text-gray-800'}`}
                              >
                                {p1Name}
                              </span>
                              <span className="text-xs text-gray-400 flex-shrink-0">
                                {match.status === 'FINISHED'
                                  ? `${match.score1 ?? 0} – ${match.score2 ?? 0}`
                                  : 'vs'}
                              </span>
                              <span
                                className={`text-sm font-medium truncate ${match.winnerId === match.participant2?.id ? 'text-green-700' : 'text-gray-800'}`}
                              >
                                {p2Name}
                              </span>
                            </div>

                            {/* Aksi — tampilkan saat kompetisi IN_PROGRESS atau untuk koreksi saat FINISHED */}
                            {(competition.status === 'IN_PROGRESS' ||
                              match.status === 'FINISHED') && (
                              <MatchResultEditor
                                match={{
                                  id: match.id,
                                  round: match.round,
                                  status: match.status,
                                  score1: match.score1,
                                  score2: match.score2,
                                  winnerId: match.winnerId,
                                  scheduledAt: match.scheduledAt?.toISOString() ?? null,
                                  participant1: match.participant1
                                    ? {
                                        id: match.participant1.id,
                                        user: match.participant1.user
                                          ? { name: match.participant1.user.name }
                                          : null,
                                        team: match.participant1.team
                                          ? { name: match.participant1.team.name }
                                          : null,
                                      }
                                    : null,
                                  participant2: match.participant2
                                    ? {
                                        id: match.participant2.id,
                                        user: match.participant2.user
                                          ? { name: match.participant2.user.name }
                                          : null,
                                        team: match.participant2.team
                                          ? { name: match.participant2.team.name }
                                          : null,
                                      }
                                    : null,
                                }}
                                competitionId={competition.id}
                                format={competition.format}
                              />
                            )}
                          </div>

                          {/* Jadwal match */}
                          {match.scheduledAt && (
                            <p className="text-xs text-blue-600 flex items-center gap-1">
                              📅{' '}
                              {match.scheduledAt.toLocaleString('id-ID', {
                                day: 'numeric',
                                month: 'long',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </NavbarWrapper>
  )
}
