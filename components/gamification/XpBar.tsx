const XP_PER_LEVEL = 100

export default function XpBar({ totalXp }: { totalXp: number }) {
  const level = Math.floor(totalXp / XP_PER_LEVEL) + 1
  const progress = totalXp % XP_PER_LEVEL
  const percent = (progress / XP_PER_LEVEL) * 100

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm text-gray-600">Level {level}</span>
        <span className="text-sm font-bold text-brand-600">{totalXp} XP</span>
      </div>
      <div className="w-full bg-gray-100 rounded-full h-2">
        <div
          className="bg-brand-500 h-2 rounded-full transition-all"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="text-xs text-gray-400 mt-1 text-right">
        {progress}/{XP_PER_LEVEL} XP ke level berikutnya
      </p>
    </div>
  )
}
