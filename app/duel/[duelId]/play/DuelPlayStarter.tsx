'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import SoloRunner from '@/app/solo/[quizId]/SoloRunner'

export default function DuelPlayStarter({
  duelId,
  quizId,
  quizName,
}: {
  duelId: string
  quizId: string
  quizName: string
}) {
  const router = useRouter()
  const [attemptId, setAttemptId] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    fetch(`/api/duels/${duelId}/play`, { method: 'POST' })
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return
        if (!json.data) {
          setError(json.error ?? 'Gagal memulai giliran duel')
          return
        }
        setAttemptId(json.data.attemptId)
      })
    return () => {
      cancelled = true
    }
  }, [duelId])

  if (error) {
    return (
      <div className="text-center py-20">
        <p className="text-red-600 mb-3">{error}</p>
        <button
          onClick={() => router.push(`/duel/${duelId}`)}
          className="text-brand-600 hover:underline"
        >
          Kembali ke detail duel
        </button>
      </div>
    )
  }

  if (!attemptId) return <p className="text-center text-gray-400 py-20">Memuat giliranmu…</p>

  return (
    <SoloRunner
      quizId={quizId}
      quizName={quizName}
      attemptId={attemptId}
      finishHref={`/duel/${duelId}`}
    />
  )
}
