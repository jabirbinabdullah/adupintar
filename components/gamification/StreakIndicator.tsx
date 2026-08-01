export default function StreakIndicator({
  currentStreak,
  longestStreak,
}: {
  currentStreak: number
  longestStreak: number
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 text-center">
      <p className="text-2xl font-bold text-gray-900">🔥 {currentStreak}</p>
      <p className="text-xs text-gray-500 mt-0.5">hari beruntun</p>
      {longestStreak > currentStreak && (
        <p className="text-xs font-medium text-brand-600 mt-0.5">Rekor: {longestStreak} hari</p>
      )}
    </div>
  )
}
