type Recommendation = {
  categoryId: string
  categoryName: string
  icon: string
  color: string
  wrongCount: number
  totalCount: number
  wrongRate: number
}

export default function PracticeRecommendations({
  recommendations,
}: {
  recommendations: Recommendation[]
}) {
  if (recommendations.length === 0) return null

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4">
      <h3 className="text-sm font-semibold text-gray-700 mb-3">Rekomendasi Latihan</h3>
      <div className="space-y-2">
        {recommendations.map((r) => (
          <div
            key={r.categoryId}
            className="flex items-center justify-between px-3 py-2 rounded-lg"
            style={{ backgroundColor: `${r.color}14` }}
          >
            <div className="flex items-center gap-2">
              <span className="text-lg">{r.icon}</span>
              <span className="text-sm font-medium text-gray-800">{r.categoryName}</span>
            </div>
            <span className="text-xs text-gray-500">
              {r.wrongCount}/{r.totalCount} salah ({Math.round(r.wrongRate * 100)}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
