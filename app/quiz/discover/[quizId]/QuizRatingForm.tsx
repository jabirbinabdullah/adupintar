'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Star } from '@/components/icons'

type Props = {
  quizId: string
  initialRating: number | null
  initialComment: string
}

export default function QuizRatingForm({ quizId, initialRating, initialComment }: Props) {
  const router = useRouter()
  const [rating, setRating] = useState(initialRating ?? 0)
  const [hoverRating, setHoverRating] = useState(0)
  const [comment, setComment] = useState(initialComment)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)

  const handleSubmit = async () => {
    if (rating < 1) {
      setError('Pilih bintang dulu, minimal 1')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/quizzes/${quizId}/rating`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating, comment: comment.trim() || undefined }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Gagal menyimpan rating')
        return
      }
      setSavedMessage('Rating tersimpan, terima kasih!')
      router.refresh()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <div className="flex items-center gap-1 mb-3">
        {[1, 2, 3, 4, 5].map((value) => (
          <button
            key={value}
            type="button"
            aria-label={`${value} bintang`}
            onClick={() => setRating(value)}
            onMouseEnter={() => setHoverRating(value)}
            onMouseLeave={() => setHoverRating(0)}
            className="p-0.5"
          >
            <Star
              className={`w-7 h-7 transition-colors ${
                value <= (hoverRating || rating) ? 'text-amber-400 fill-amber-400' : 'text-gray-300'
              }`}
            />
          </button>
        ))}
      </div>
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        maxLength={300}
        rows={2}
        placeholder="Komentar (opsional)"
        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 mb-3"
      />
      {error && <p className="text-sm text-red-500 mb-2">{error}</p>}
      {savedMessage && !error && <p className="text-sm text-green-600 mb-2">{savedMessage}</p>}
      <button
        onClick={handleSubmit}
        disabled={saving}
        className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
      >
        {saving ? 'Menyimpan...' : initialRating ? 'Perbarui Rating' : 'Kirim Rating'}
      </button>
    </div>
  )
}
