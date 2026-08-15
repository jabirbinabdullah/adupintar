'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Flame } from '@/components/icons'

export default function StreakWagerForm({
  atRisk,
  activeWagerXp,
}: {
  atRisk: boolean
  activeWagerXp: number | null
}) {
  const router = useRouter()
  const [amount, setAmount] = useState(20)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  if (!atRisk) return null

  if (activeWagerXp) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
        <p className="text-sm font-medium text-amber-800 flex items-start gap-1.5">
          <Flame className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600" />
          {activeWagerXp} XP dipertaruhkan — main kuis hari ini biar streak-mu lanjut & XP-nya
          kembali dobel!
        </p>
      </div>
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    const res = await fetch('/api/gamification/streak-wager', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount }),
    })
    setLoading(false)
    if (!res.ok) {
      const data = await res.json()
      setError(data.error || 'Gagal memasang wager')
    } else {
      router.refresh()
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2"
    >
      <p className="text-sm font-medium text-amber-800 flex items-center gap-1.5">
        <Flame className="w-4 h-4 text-amber-600" />
        Streak kamu terancam hilang hari ini!
      </p>
      <p className="text-xs text-amber-700">
        Pertaruhkan sebagian XP-mu — main lagi sebelum hari ini berakhir, XP-nya kembali dobel.
        Kalau tidak, XP yang dipertaruhkan hilang.
      </p>
      <div className="flex items-center gap-2">
        <input
          type="number"
          min={5}
          max={200}
          value={amount}
          onChange={(e) => setAmount(Number(e.target.value))}
          className="w-24 px-3 py-1.5 border border-amber-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
        />
        <span className="text-xs text-amber-700">XP</span>
        <button
          type="submit"
          disabled={loading}
          className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors"
        >
          {loading ? 'Memasang...' : 'Pertaruhkan'}
        </button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </form>
  )
}
