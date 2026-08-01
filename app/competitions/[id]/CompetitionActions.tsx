'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function CompetitionActions({ competitionId }: { competitionId: string }) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  const handleRegister = async () => {
    setError('')
    setLoading(true)
    const res = await fetch(`/api/competitions/${competitionId}/register`, { method: 'POST' })
    setLoading(false)
    const data = await res.json()
    if (!res.ok) setError(data.error || 'Gagal mendaftar')
    else {
      setMessage('Pendaftaran berhasil!')
      router.refresh() // Re-fetch server component data to show new participant
    }
  }

  return (
    <div>
      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">
          {error}
        </p>
      )}
      {message && (
        <p className="text-sm text-green-600 bg-green-50 border border-green-200 rounded-lg px-3 py-2 mb-3">
          {message}
        </p>
      )}
      <button
        onClick={handleRegister}
        disabled={loading}
        className="px-5 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
      >
        {loading ? 'Mendaftarkan...' : 'Daftar Sekarang'}
      </button>
    </div>
  )
}
