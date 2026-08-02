'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function StartAttemptButton({ assessmentId }: { assessmentId: string }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleStart = async () => {
    if (!confirm('Mulai ujian sekarang? Timer akan langsung berjalan dan tidak bisa dijeda.')) {
      return
    }
    setLoading(true)
    setError('')
    const res = await fetch(`/api/assessments/${assessmentId}/attempts`, { method: 'POST' })
    const data = await res.json()
    setLoading(false)

    if (!res.ok) {
      if (res.status === 409 && data.data?.id) {
        router.push(`/assessments/${assessmentId}/attempt`)
        return
      }
      setError(data.error)
      return
    }

    router.push(`/assessments/${assessmentId}/attempt`)
  }

  return (
    <div>
      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">
          {error}
        </p>
      )}
      <button
        onClick={handleStart}
        disabled={loading}
        className="w-full px-4 py-3 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-semibold rounded-lg"
      >
        {loading ? 'Memulai…' : 'Mulai Ujian'}
      </button>
    </div>
  )
}
