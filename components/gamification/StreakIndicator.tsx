import { Flame } from '@/components/icons'

export default function StreakIndicator({
  currentStreak,
  longestStreak,
}: {
  currentStreak: number
  longestStreak: number
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 text-center">
      <p className="text-2xl font-bold text-gray-900 flex items-center justify-center gap-1.5">
        <Flame className={`w-6 h-6 ${currentStreak > 0 ? 'text-orange-500' : 'text-gray-300'}`} />
        {currentStreak}
      </p>
      <p className="text-xs text-gray-500 mt-0.5">hari beruntun</p>
      {longestStreak > currentStreak && (
        <p className="text-xs font-medium text-brand-600 mt-0.5">Rekor: {longestStreak} hari</p>
      )}
    </div>
  )
}
