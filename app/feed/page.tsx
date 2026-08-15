import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { unstable_cache } from 'next/cache'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import Avatar from '@/components/Avatar'
import Link from 'next/link'
import { Medal, Trophy, Target, Users, Inbox, Sparkles } from '@/components/icons'

const activityIcon: Record<string, (props: { className?: string }) => JSX.Element> = {
  JOINED_COMPETITION: Medal,
  WON_MATCH: Trophy,
  QUIZ_PLAYED: Target,
}

function timeAgo(date: Date): string {
  const diffMs = Date.now() - date.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return 'baru saja'
  if (diffMin < 60) return `${diffMin} menit lalu`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour} jam lalu`
  const diffDay = Math.floor(diffHour / 24)
  return `${diffDay} hari lalu`
}

// Aktivitas per-user (di-key lewat argumen userId) — cache singkat cukup karena
// feed tidak butuh update real-time, tapi tetap terisolasi per pengguna.
const getFeedActivities = unstable_cache(
  async (userId: string) => {
    const following = await prisma.follow.findMany({
      where: { followerId: userId },
      select: { followingId: true },
    })
    const followingIds = following.map((f) => f.followingId)

    const activities =
      followingIds.length > 0
        ? await prisma.activityFeed.findMany({
            where: { actorId: { in: followingIds } },
            orderBy: { createdAt: 'desc' },
            take: 30,
            include: { actor: { select: { id: true, name: true, avatarUrl: true } } },
          })
        : []

    return { followingIds, activities }
  },
  ['feed-activities'],
  { revalidate: 30 }
)

export default async function FeedPage() {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')

  const { followingIds, activities } = await getFeedActivities(session.user.id)

  return (
    <NavbarWrapper>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Feed Aktivitas</h1>
        <p className="text-sm text-gray-500 mt-1">Aktivitas dari orang yang Anda ikuti</p>
      </div>

      {followingIds.length === 0 ? (
        <div className="text-center py-16">
          <Users className="w-10 h-10 mx-auto mb-3 text-gray-300" />
          <p className="text-gray-600 font-medium">Belum mengikuti siapapun</p>
          <p className="text-sm text-gray-400 mt-1">
            Ikuti pemain lain dari{' '}
            <Link href="/leaderboard" className="text-brand-600 hover:underline">
              Leaderboard
            </Link>{' '}
            untuk melihat aktivitas mereka di sini.
          </p>
        </div>
      ) : activities.length === 0 ? (
        <div className="text-center py-16">
          <Inbox className="w-10 h-10 mx-auto mb-3 text-gray-300" />
          <p className="text-gray-500">Belum ada aktivitas terbaru.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {activities.map((a) => (
            <div
              key={a.id}
              className="bg-white border border-gray-200 rounded-xl px-4 py-3 flex items-start gap-3"
            >
              <Avatar name={a.actor.name} url={a.actor.avatarUrl ?? null} size={36} />
              <div className="flex-1 min-w-0">
                <p className="text-sm text-gray-800 flex items-start gap-1.5">
                  {(() => {
                    const Icon = activityIcon[a.type] ?? Sparkles
                    return <Icon className="w-4 h-4 mt-0.5 flex-shrink-0 text-brand-500" />
                  })()}
                  {a.description}
                </p>
                <p className="text-xs text-gray-400 mt-0.5">{timeAgo(a.createdAt)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </NavbarWrapper>
  )
}
