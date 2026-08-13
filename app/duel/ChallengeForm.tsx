'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

type Friend = { id: string; name: string }
type Quiz = { id: string; name: string; totalQuestions: number }

export default function ChallengeForm({
  friends,
  quizzes,
}: {
  friends: Friend[]
  quizzes: Quiz[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [opponentId, setOpponentId] = useState('')
  const [quizId, setQuizId] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    if (!opponentId || !quizId) return
    setLoading(true)
    setError('')
    const res = await fetch('/api/duels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ opponentId, quizId }),
    })
    const json = await res.json()
    setLoading(false)
    if (!json.data) {
      setError(json.error ?? 'Gagal membuat tantangan')
      return
    }
    setOpen(false)
    setOpponentId('')
    setQuizId('')
    router.refresh()
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-lg transition-colors flex-shrink-0"
      >
        + Tantang Teman
      </button>
    )
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 w-full max-w-sm space-y-3">
      {friends.length === 0 ? (
        <p className="text-sm text-gray-500">
          Kamu belum punya teman saling-follow untuk ditantang. Follow seseorang dan minta mereka
          follow balik dulu.
        </p>
      ) : (
        <>
          <div>
            <label className="text-xs font-medium text-gray-600">Lawan</label>
            <select
              value={opponentId}
              onChange={(e) => setOpponentId(e.target.value)}
              className="w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg text-sm"
            >
              <option value="">Pilih teman</option>
              {friends.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600">Kuis</label>
            <select
              value={quizId}
              onChange={(e) => setQuizId(e.target.value)}
              className="w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg text-sm"
            >
              <option value="">Pilih kuis</option>
              {quizzes.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name} ({q.totalQuestions} soal)
                </option>
              ))}
            </select>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button
              onClick={submit}
              disabled={!opponentId || !quizId || loading}
              className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg"
            >
              {loading ? 'Mengirim…' : 'Kirim Tantangan'}
            </button>
            <button
              onClick={() => setOpen(false)}
              className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 text-sm font-semibold rounded-lg"
            >
              Batal
            </button>
          </div>
        </>
      )}
    </div>
  )
}
