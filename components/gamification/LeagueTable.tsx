import Avatar from '@/components/Avatar'
import { TIER_LABEL } from '@/lib/league'
import type { LeagueTier } from '@prisma/client'

const TIER_BADGE_COLOR: Record<LeagueTier, string> = {
  BRONZE: 'bg-amber-100 text-amber-700',
  SILVER: 'bg-gray-100 text-gray-600',
  GOLD: 'bg-yellow-100 text-yellow-700',
  PLATINUM: 'bg-cyan-100 text-cyan-700',
  DIAMOND: 'bg-purple-100 text-purple-700',
}

type LeagueEntry = {
  userId: string
  name: string
  avatarUrl: string | null
  xpGained: number
  rank: number
}

export default function LeagueTable({
  tier,
  entries,
  currentUserId,
}: {
  tier: LeagueTier
  weekStart: string
  entries: LeagueEntry[]
  currentUserId?: string
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-700">Liga Mingguan</h3>
        <span
          className={`text-xs font-semibold px-2 py-0.5 rounded-full ${TIER_BADGE_COLOR[tier]}`}
        >
          {TIER_LABEL[tier]}
        </span>
      </div>
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-gray-500 uppercase text-xs">
          <tr>
            {['#', 'Pemain', 'XP Minggu Ini'].map((h) => (
              <th key={h} className="px-4 py-2 text-left">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {entries.map((e) => (
            <tr
              key={e.userId}
              className={e.userId === currentUserId ? 'bg-brand-50' : 'hover:bg-gray-50'}
            >
              <td className="px-4 py-3 text-gray-500">{e.rank}</td>
              <td className="px-4 py-3">
                <div className="flex items-center gap-2">
                  <Avatar name={e.name} url={e.avatarUrl} size={24} />
                  <span
                    className={`font-medium ${e.userId === currentUserId ? 'text-brand-700' : 'text-gray-900'}`}
                  >
                    {e.name}
                  </span>
                </div>
              </td>
              <td className="px-4 py-3 font-bold text-brand-600">{e.xpGained}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
