'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function DuelDetailActions({
  duelId,
  status,
  isOpponent,
  isMyTurn,
}: {
  duelId: string
  status: 'PENDING' | 'ACTIVE' | 'FINISHED' | 'DECLINED'
  isOpponent: boolean
  isMyTurn: boolean
}) {
  const router = useRouter()
  const [loading, setLoading] = useState<'accept' | 'decline' | null>(null)

  const respond = async (action: 'accept' | 'decline') => {
    setLoading(action)
    await fetch(`/api/duels/${duelId}/${action}`, { method: 'POST' })
    setLoading(null)
    router.refresh()
  }

  if (status === 'PENDING' && isOpponent) {
    return (
      <div className="flex justify-center gap-3">
        <button
          onClick={() => respond('accept')}
          disabled={loading !== null}
          className="px-6 py-2.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-semibold rounded-lg"
        >
          {loading === 'accept' ? 'Memproses…' : 'Terima Tantangan'}
        </button>
        <button
          onClick={() => respond('decline')}
          disabled={loading !== null}
          className="px-6 py-2.5 bg-gray-200 hover:bg-gray-300 disabled:opacity-50 text-gray-700 font-semibold rounded-lg"
        >
          {loading === 'decline' ? 'Memproses…' : 'Tolak'}
        </button>
      </div>
    )
  }

  if (status === 'ACTIVE' && isMyTurn) {
    return (
      <div className="text-center">
        <button
          onClick={() => router.push(`/duel/${duelId}/play`)}
          className="px-6 py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-lg"
        >
          Mainkan Giliranmu →
        </button>
      </div>
    )
  }

  return null
}
