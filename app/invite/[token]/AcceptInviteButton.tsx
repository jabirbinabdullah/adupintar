'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

type Props = {
  token: string
  competitionId: string
}

export default function AcceptInviteButton({ token, competitionId }: Props) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleAccept = async () => {
    setLoading(true)
    setError('')

    const res = await fetch(`/api/invite/${token}/accept`, { method: 'POST' })
    const data = await res.json()

    if (res.ok) {
      router.push(`/competitions/${competitionId}`)
    } else if (res.status === 401) {
      // Belum login — arahkan ke halaman login, lalu kembali ke sini
      router.push(`/login?callbackUrl=/invite/${token}`)
    } else {
      setError(data.error ?? 'Terjadi kesalahan')
      setLoading(false)
    }
  }

  return (
    <div className="space-y-3">
      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
      <button
        onClick={handleAccept}
        disabled={loading}
        className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold rounded-xl text-base transition-colors"
      >
        {loading ? 'Memproses...' : 'Terima Undangan & Daftar'}
      </button>
      <p className="text-xs text-center text-gray-400">
        Anda harus login terlebih dahulu untuk menerima undangan ini.
      </p>
    </div>
  )
}
