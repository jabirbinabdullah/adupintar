import EmojiIcon from '@/components/EmojiIcon'

type AchievementItem = {
  key: string
  name: string
  description: string
  icon: string
  unlockedAt: string | null
}

export default function AchievementGrid({ achievements }: { achievements: AchievementItem[] }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {achievements.map((a) => {
        const unlocked = a.unlockedAt !== null
        return (
          <div
            key={a.key}
            className={`border rounded-xl p-4 text-center transition-opacity ${
              unlocked ? 'bg-white border-brand-200' : 'bg-gray-50 border-gray-200 opacity-60'
            }`}
          >
            <EmojiIcon
              emoji={a.icon}
              className={`w-8 h-8 mx-auto mb-1.5 ${unlocked ? 'text-brand-600' : 'text-gray-300'}`}
            />
            <p className="text-sm font-semibold text-gray-800">{a.name}</p>
            <p className="text-xs text-gray-500 mt-0.5">{a.description}</p>
            {unlocked && (
              <p className="text-xs font-medium text-brand-600 mt-1">
                {new Date(a.unlockedAt!).toLocaleDateString('id-ID', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </p>
            )}
          </div>
        )
      })}
    </div>
  )
}
