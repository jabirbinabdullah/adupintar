import { unstable_cache } from 'next/cache'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import Avatar from '@/components/Avatar'
import FollowButton from '@/components/FollowButton'
import LeagueTable from '@/components/gamification/LeagueTable'
import { getWeeklyLeagueForUser } from '@/lib/league'

type LeaderboardRow = {
  id: string
  name: string
  avatarUrl: string | null
  competitions: number
  wins: number
  draws: number
  losses: number
  played: number
  points: number
}

// Query murni (tanpa session/cookies) supaya bisa di-cache lintas request — lihat getLeaderboard di bawah.
async function fetchLeaderboard(): Promise<LeaderboardRow[]> {
  // Agregasi wins/draws/losses/points dihitung di Postgres (bukan di-load lalu dihitung di Node),
  // supaya cost query tidak ikut membesar seiring jumlah user & match bertambah.
  // "competitions" dihitung terpisah dari match_stats: itu jumlah SEMUA kompetisi yang
  // diikuti user (termasuk yang belum ada match FINISHED-nya), bukan cuma yang sudah ada hasil.
  // Hasil match kompetisi milik tim (Fase 8.4) tidak dihitung: ketua tim bisa mengisi
  // hasilnya sendiri, jadi peringkat global hanya memakai kompetisi platform.
  return prisma.$queryRaw<LeaderboardRow[]>`
    WITH match_stats AS (
      SELECT
        r."userId" AS user_id,
        COALESCE(SUM(CASE WHEN m."winnerId" = r.id THEN 1 ELSE 0 END), 0)::int AS wins,
        COALESCE(SUM(CASE WHEN m."winnerId" IS NULL THEN 1 ELSE 0 END), 0)::int AS draws,
        COALESCE(SUM(CASE WHEN m."winnerId" IS NOT NULL AND m."winnerId" != r.id THEN 1 ELSE 0 END), 0)::int AS losses,
        COUNT(m.id)::int AS played
      FROM "Registration" r
      JOIN "Competition" c ON c.id = r."competitionId" AND c."organizerTeamId" IS NULL
      JOIN "Match" m ON m.status = 'FINISHED' AND (m."participant1Id" = r.id OR m."participant2Id" = r.id)
      WHERE r."userId" IS NOT NULL
      GROUP BY r."userId"
    ),
    reg_counts AS (
      SELECT "userId" AS user_id, COUNT(DISTINCT "competitionId")::int AS competitions
      FROM "Registration"
      WHERE "userId" IS NOT NULL
      GROUP BY "userId"
    )
    SELECT
      u.id,
      u.name,
      u."avatarUrl",
      rc.competitions,
      ms.wins,
      ms.draws,
      ms.losses,
      ms.played,
      (ms.wins * 3 + ms.draws)::int AS points
    FROM "User" u
    JOIN match_stats ms ON ms.user_id = u.id
    JOIN reg_counts rc ON rc.user_id = u.id
    ORDER BY points DESC, ms.wins DESC, u.name ASC
  `
}

// Leaderboard sama untuk semua pengunjung — cache 60 detik supaya klik berulang
// ke halaman ini tidak menjalankan ulang agregasi dari nol tiap kali.
const getLeaderboard = unstable_cache(fetchLeaderboard, ['leaderboard'], {
  revalidate: 60,
  tags: ['leaderboard'],
})

export default async function LeaderboardPage() {
  const session = await getServerSession(authOptions)

  const ranked = await getLeaderboard()

  // Ambil daftar yang sedang diikuti oleh session user
  const followingIds = new Set<string>()
  let myLeague: Awaited<ReturnType<typeof getWeeklyLeagueForUser>> = null
  if (session) {
    const [follows, league] = await Promise.all([
      prisma.follow.findMany({
        where: { followerId: session.user.id },
        select: { followingId: true },
      }),
      getWeeklyLeagueForUser(session.user.id),
    ])
    follows.forEach((f) => followingIds.add(f.followingId))
    myLeague = league
  }

  return (
    <NavbarWrapper wide>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Leaderboard Global</h1>
        <p className="text-sm text-gray-500 mt-1">
          Ranking pemain berdasarkan total poin kompetisi
        </p>
      </div>

      {myLeague && (
        <div className="mb-6">
          <LeagueTable
            tier={myLeague.tier}
            weekStart={myLeague.weekStart}
            entries={myLeague.entries}
            currentUserId={session!.user.id}
          />
        </div>
      )}

      {ranked.length === 0 ? (
        <p className="text-sm text-gray-400">Belum ada data pertandingan.</p>
      ) : (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 uppercase text-xs">
              <tr>
                {['#', 'Pemain', 'Kompetisi', 'Main', 'M', 'S', 'K', 'Poin', ''].map((h) => (
                  <th key={h} className="px-4 py-3 text-left">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {ranked.map((u, i) => {
                const rank = i + 1
                // Emas/perak/perunggu lewat badge berwarna (bukan cuma warna teks) supaya
                // podium terbaca sekilas — sebelumnya rank 1 & 3 nyaris sama-sama kuning/oranye.
                const medalStyle =
                  rank === 1
                    ? 'bg-yellow-400 text-white'
                    : rank === 2
                      ? 'bg-slate-400 text-white'
                      : rank === 3
                        ? 'bg-amber-700 text-white'
                        : ''

                return (
                  <tr key={u.id} className={`hover:bg-gray-50 ${rank <= 3 ? 'bg-gray-50/50' : ''}`}>
                    <td className="px-4 py-3">
                      {rank <= 3 ? (
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${medalStyle}`}
                        >
                          {rank}
                        </span>
                      ) : (
                        <span className="text-gray-400">{rank}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Avatar name={u.name} url={u.avatarUrl} size={28} />
                        <span className="font-medium text-gray-900">{u.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-gray-600">{u.competitions}</td>
                    <td className="px-4 py-3 text-gray-600">{u.played}</td>
                    <td className="px-4 py-3 text-green-600 font-medium">{u.wins}</td>
                    <td className="px-4 py-3 text-gray-500">{u.draws}</td>
                    <td className="px-4 py-3 text-red-500">{u.losses}</td>
                    <td className="px-4 py-3 font-bold text-brand-600">{u.points}</td>
                    <td className="px-4 py-3">
                      {session && session.user.id !== u.id && (
                        <FollowButton targetId={u.id} initialFollowing={followingIds.has(u.id)} />
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </NavbarWrapper>
  )
}
