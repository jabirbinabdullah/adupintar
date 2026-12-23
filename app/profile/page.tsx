import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import StatusBadge from '@/components/StatusBadge'
import CreateTeamForm from './CreateTeamForm'
import AvatarUpload from './AvatarUpload'
import DemographicsForm from './DemographicsForm'
import XpBar from '@/components/gamification/XpBar'
import StreakIndicator from '@/components/gamification/StreakIndicator'
import StreakWagerForm from '@/components/gamification/StreakWagerForm'
import LeagueTable from '@/components/gamification/LeagueTable'
import AchievementGrid from '@/components/gamification/AchievementGrid'
import AiInsightsToggle from '@/components/gamification/AiInsightsToggle'
import PushNotificationToggle from '@/components/PushNotificationToggle'
import PracticeRecommendations from '@/components/gamification/PracticeRecommendations'
import { yesterdayJakartaDateString } from '@/lib/streak'
import { getWeeklyLeagueForUser } from '@/lib/league'
import { getAchievementsForUser } from '@/lib/achievements'
import { getPracticeRecommendations } from '@/lib/recommendations'

const formatLabel: Record<string, string> = {
  SINGLE_ELIMINATION: 'Eliminasi',
  ROUND_ROBIN: 'Round Robin',
  HYBRID: 'Hybrid',
}

const compStatusLabel: Record<string, string> = {
  PENDING: 'Menunggu',
  IN_PROGRESS: 'Berlangsung',
  FINISHED: 'Selesai',
}

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 text-center">
      <p className="text-2xl font-bold text-gray-900">{value}</p>
      <p className="text-xs text-gray-500 mt-0.5">{label}</p>
      {sub && <p className="text-xs font-medium text-brand-600 mt-0.5">{sub}</p>}
    </div>
  )
}

export default async function ProfilePage() {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')

  const [user, league, achievements, recommendations] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      include: {
        team: true,
        ledTeam: true,
        registrations: {
          include: {
            competition: true,
            matchesAsP1: { where: { status: 'FINISHED' } },
            matchesAsP2: { where: { status: 'FINISHED' } },
          },
          orderBy: { createdAt: 'desc' },
        },
        quizResults: {
          orderBy: { playedAt: 'desc' },
          take: 10,
        },
        demographics: {
          select: { gender: true, birthYear: true, country: true, province: true },
        },
        xp: true,
        streak: true,
      },
    }),
    getWeeklyLeagueForUser(session.user.id),
    getAchievementsForUser(session.user.id),
    getPracticeRecommendations(session.user.id),
  ])

  if (!user) redirect('/login')

  // Streak "berisiko" hilang hari ini: sudah pernah main (streak > 0) tapi hari
  // ini belum, dan kemarin masih aktif — lihat lib/streak.ts.
  const streakAtRisk =
    !!user.streak &&
    user.streak.currentStreak > 0 &&
    user.streak.lastActiveDate === yesterdayJakartaDateString()

  // Hitung statistik dari match yang sudah selesai
  const stats = user.registrations.reduce(
    (acc, reg) => {
      const allMatches = [...reg.matchesAsP1, ...reg.matchesAsP2]
      for (const m of allMatches) {
        if (m.winnerId === reg.id) acc.wins++
        else if (m.winnerId === null) acc.draws++
        else acc.losses++
        acc.total++
      }
      return acc
    },
    { wins: 0, draws: 0, losses: 0, total: 0 }
  )

  const winRate = stats.total > 0 ? Math.round((stats.wins / stats.total) * 100) : 0

  // Statistik tim jika user anggota tim
  let teamStandings: Array<{
    competitionName: string
    wins: number
    draws: number
    losses: number
    points: number
    played: number
  }> = []

  if (user.teamId) {
    const teamRegs = await prisma.registration.findMany({
      where: { teamId: user.teamId },
      include: {
        competition: true,
        standing: true,
      },
    })
    teamStandings = teamRegs
      .filter((r) => r.standing)
      .map((r) => ({
        competitionName: r.competition.name,
        wins: r.standing!.wins,
        draws: r.standing!.draws,
        losses: r.standing!.losses,
        points: r.standing!.points,
        played: r.standing!.played,
      }))
  }

  return (
    <NavbarWrapper>
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Profil</h1>

      {/* Informasi Akun */}
      <div className="bg-white border border-gray-200 rounded-2xl p-6 mb-6">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-4">
          Informasi Akun
        </h2>
        <div className="mb-5">
          <AvatarUpload currentUrl={user.avatarUrl ?? null} name={user.name} target="user" />
        </div>
        <div className="space-y-2">
          {[
            { label: 'Nama', value: user.name },
            { label: 'Email', value: user.email },
          ].map(({ label, value }) => (
            <div key={label} className="flex justify-between text-sm">
              <span className="text-gray-500">{label}</span>
              <span className="font-medium text-gray-900">{value}</span>
            </div>
          ))}
          <div className="flex justify-between text-sm">
            <span className="text-gray-500">Role</span>
            <span
              className={`font-semibold ${user.role === 'ADMIN' ? 'text-purple-600' : 'text-gray-700'}`}
            >
              {user.role}
            </span>
          </div>
        </div>
      </div>

      {/* Notifikasi */}
      <div className="bg-white border border-gray-200 rounded-2xl p-6 mb-6">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-4">
          Notifikasi
        </h2>
        <PushNotificationToggle />
      </div>

      {/* Gamifikasi — XP & Streak */}
      <div className="mb-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2">
          <XpBar totalXp={user.xp?.totalXp ?? 0} />
        </div>
        <StreakIndicator
          currentStreak={user.streak?.currentStreak ?? 0}
          longestStreak={user.streak?.longestStreak ?? 0}
        />
      </div>

      {/* Streak Wager */}
      <div className="mb-6">
        <StreakWagerForm atRisk={streakAtRisk} activeWagerXp={user.streak?.wagerXp ?? null} />
      </div>

      {/* Liga Mingguan */}
      {league && (
        <div className="mb-6">
          <LeagueTable
            tier={league.tier}
            weekStart={league.weekStart}
            entries={league.entries}
            currentUserId={user.id}
          />
        </div>
      )}

      {/* Achievement */}
      <div className="mb-6">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">
          Achievement
        </h2>
        <AchievementGrid achievements={achievements} />
      </div>

      {/* AI & Personalisasi */}
      <div className="mb-6 space-y-3">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">
          AI & Personalisasi
        </h2>
        <AiInsightsToggle initialEnabled={user.aiInsightsEnabled} />
        {user.aiInsightsEnabled && <PracticeRecommendations recommendations={recommendations} />}
      </div>

      {/* Statistik */}
      <div className="mb-6">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">
          Statistik Kompetisi
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard label="Total Kompetisi" value={user.registrations.length} />
          <StatCard label="Menang" value={stats.wins} />
          <StatCard label="Seri" value={stats.draws} />
          <StatCard label="Kalah" value={stats.losses} />
        </div>
        {stats.total > 0 && (
          <div className="mt-3 bg-white border border-gray-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-gray-600">Win Rate</span>
              <span className="text-sm font-bold text-brand-600">{winRate}%</span>
            </div>
            <div className="w-full bg-gray-100 rounded-full h-2">
              <div
                className="bg-brand-500 h-2 rounded-full transition-all"
                style={{ width: `${winRate}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Riwayat Kompetisi */}
      <div className="mb-6">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">
          Riwayat Kompetisi
        </h2>
        {user.registrations.length === 0 ? (
          <p className="text-sm text-gray-400">Belum pernah mengikuti kompetisi.</p>
        ) : (
          <div className="space-y-2">
            {user.registrations.map((reg) => {
              const allMatches = [...reg.matchesAsP1, ...reg.matchesAsP2]
              const wins = allMatches.filter((m) => m.winnerId === reg.id).length
              const draws = allMatches.filter(
                (m) => m.status === 'FINISHED' && m.winnerId === null
              ).length
              const losses = allMatches.filter(
                (m) => m.status === 'FINISHED' && m.winnerId !== null && m.winnerId !== reg.id
              ).length

              return (
                <div
                  key={reg.id}
                  className="bg-white border border-gray-200 rounded-xl px-4 py-3 flex items-center justify-between"
                >
                  <div>
                    <p className="text-sm font-medium text-gray-800">{reg.competition.name}</p>
                    <div className="flex gap-2 mt-1">
                      <span className="text-xs text-gray-400">
                        {formatLabel[reg.competition.format] ?? reg.competition.format}
                      </span>
                      {allMatches.length > 0 && (
                        <span className="text-xs text-gray-400">
                          {wins}M {draws}S {losses}K
                        </span>
                      )}
                    </div>
                  </div>
                  <StatusBadge
                    status={reg.competition.status}
                    label={compStatusLabel[reg.competition.status]}
                    className="font-medium"
                  />
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Riwayat Kuis */}
      {user.quizResults.length > 0 && (
        <div className="mb-6">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">
            Riwayat Kuis
          </h2>
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-500 uppercase text-xs">
                <tr>
                  {['Kuis', 'Skor', 'Tanggal'].map((h) => (
                    <th key={h} className="px-4 py-2 text-left">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {user.quizResults.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium text-gray-800">{r.quizId}</td>
                    <td className="px-4 py-3 font-bold text-brand-600">{r.score}</td>
                    <td className="px-4 py-3 text-gray-500">
                      {new Date(r.playedAt).toLocaleDateString('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {user.quizResults.length > 0 && (
            <p className="text-xs text-gray-400 mt-1 text-right">
              Rata-rata skor:{' '}
              <span className="font-semibold text-gray-600">
                {Math.round(
                  user.quizResults.reduce((s, r) => s + r.score, 0) / user.quizResults.length
                )}
              </span>
            </p>
          )}
        </div>
      )}

      {/* Status Tim */}
      <div className="bg-white border border-gray-200 rounded-2xl p-6 mb-6">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">
          Status Tim
        </h2>
        {user.ledTeam && (
          <div className="space-y-3">
            <p className="text-sm text-gray-700">
              Anda memimpin tim{' '}
              <span className="font-semibold text-brand-600">{user.ledTeam.name}</span>
            </p>
            <AvatarUpload
              currentUrl={user.ledTeam.avatarUrl ?? null}
              name={user.ledTeam.name}
              target="team"
              label="Foto Tim"
            />
          </div>
        )}
        {user.team && !user.ledTeam && (
          <p className="text-sm text-gray-700">
            Anda anggota tim <span className="font-semibold text-brand-600">{user.team.name}</span>
          </p>
        )}
        {!user.teamId && (
          <div>
            <p className="text-sm text-gray-500 mb-3">Anda belum bergabung dengan tim manapun.</p>
            <CreateTeamForm />
          </div>
        )}
        {user.teamId && (
          <Link
            href="/team"
            className="inline-block mt-4 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-lg transition-colors"
          >
            {user.ledTeam ? 'Kelola Kompetisi Tim' : 'Lihat Kompetisi Tim'}
          </Link>
        )}
      </div>

      {/* Profil demografis opsional */}
      <div className="bg-white border border-gray-200 rounded-2xl p-6 mb-6">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">
          Data Statistik (Opsional)
        </h2>
        <DemographicsForm initial={user.demographics} />
      </div>

      {/* Statistik Tim */}
      {teamStandings.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">
            Performa Tim di Kompetisi
          </h2>
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-500 uppercase text-xs">
                <tr>
                  {['Kompetisi', 'Main', 'M', 'S', 'K', 'Poin'].map((h) => (
                    <th key={h} className="px-4 py-2 text-left">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {teamStandings.map((s, i) => (
                  <tr key={i} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium text-gray-800">{s.competitionName}</td>
                    <td className="px-4 py-3 text-gray-600">{s.played}</td>
                    <td className="px-4 py-3 text-green-600 font-medium">{s.wins}</td>
                    <td className="px-4 py-3 text-gray-500">{s.draws}</td>
                    <td className="px-4 py-3 text-red-500">{s.losses}</td>
                    <td className="px-4 py-3 font-bold text-brand-600">{s.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </NavbarWrapper>
  )
}
