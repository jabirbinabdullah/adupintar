import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import Avatar from '@/components/Avatar'
import FollowButton from '@/components/FollowButton'

export default async function LeaderboardPage() {
  const session = await getServerSession(authOptions)

  // Ambil semua user dengan registration + match mereka
  const users = await prisma.user.findMany({
    include: {
      registrations: {
        include: {
          matchesAsP1: { where: { status: 'FINISHED' } },
          matchesAsP2: { where: { status: 'FINISHED' } },
          competition: { select: { status: true } },
        },
      },
    },
  })

  // Ambil daftar yang sedang diikuti oleh session user
  const followingIds = new Set<string>()
  if (session) {
    const follows = await prisma.follow.findMany({
      where: { followerId: session.user.id },
      select: { followingId: true },
    })
    follows.forEach((f) => followingIds.add(f.followingId))
  }

  // Hitung stats per user
  const ranked = users
    .map((user) => {
      let wins = 0, draws = 0, losses = 0, played = 0
      const competitionIds = new Set<string>()

      for (const reg of user.registrations) {
        competitionIds.add(reg.competitionId)
        const matches = [...reg.matchesAsP1, ...reg.matchesAsP2]
        for (const m of matches) {
          played++
          if (m.winnerId === reg.id) wins++
          else if (m.winnerId === null) draws++
          else losses++
        }
      }

      return {
        id: user.id,
        name: user.name,
        avatarUrl: user.avatarUrl,
        competitions: competitionIds.size,
        wins,
        draws,
        losses,
        played,
        points: wins * 3 + draws,
      }
    })
    // Urutkan: poin tertinggi → wins tertinggi → nama A-Z
    .sort((a, b) => b.points - a.points || b.wins - a.wins || a.name.localeCompare(b.name))
    // Hanya tampilkan user yang pernah main minimal 1 match
    .filter((u) => u.played > 0)

  return (
    <NavbarWrapper>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Leaderboard Global</h1>
        <p className="text-sm text-gray-500 mt-1">Ranking pemain berdasarkan total poin kompetisi</p>
      </div>

      {ranked.length === 0 ? (
        <p className="text-sm text-gray-400">Belum ada data pertandingan.</p>
      ) : (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 uppercase text-xs">
              <tr>
                {['#', 'Pemain', 'Kompetisi', 'Main', 'M', 'S', 'K', 'Poin', ''].map((h) => (
                  <th key={h} className="px-4 py-3 text-left">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {ranked.map((u, i) => {
                const rank = i + 1
                const rankStyle =
                  rank === 1 ? 'text-yellow-500 font-bold' :
                  rank === 2 ? 'text-gray-400 font-bold' :
                  rank === 3 ? 'text-amber-600 font-bold' :
                  'text-gray-400'

                return (
                  <tr key={u.id} className={`hover:bg-gray-50 ${rank <= 3 ? 'bg-gray-50/50' : ''}`}>
                    <td className={`px-4 py-3 ${rankStyle}`}>{rank}</td>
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
