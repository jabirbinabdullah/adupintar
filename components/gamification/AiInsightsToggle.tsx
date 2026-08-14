'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

export default function AiInsightsToggle({ initialEnabled }: { initialEnabled: boolean }) {
  const router = useRouter()
  const [enabled, setEnabled] = useState(initialEnabled)
  const [pending, startTransition] = useTransition()

  const toggle = () => {
    const next = !enabled
    startTransition(async () => {
      const res = await fetch('/api/users/ai-insights', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      })
      if (res.ok) {
        setEnabled(next)
        router.refresh()
      }
    })
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-semibold text-gray-800">Insight AI</p>
        <p className="text-xs text-gray-500 mt-0.5">
          Aktifkan petunjuk AI saat jawab salah, rekomendasi latihan personal, dan ringkasan
          performa mingguan lewat notifikasi.
        </p>
      </div>
      <button
        onClick={toggle}
        disabled={pending}
        role="switch"
        aria-checked={enabled}
        className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
          enabled ? 'bg-brand-600' : 'bg-gray-300'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
            enabled ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  )
}
