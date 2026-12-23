'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

type Props = { teamName: string; initialName: string; initialColor: string }

export default function BrandingForm({ teamName, initialName, initialColor }: Props) {
  const router = useRouter()
  const [brandName, setBrandName] = useState(initialName)
  const [brandColor, setBrandColor] = useState(initialColor)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setMessage(null)
    const res = await fetch('/api/teams/branding', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brandName, brandColor }),
    })
    setSaving(false)
    if (res.ok) {
      setMessage({ ok: true, text: 'Branding tersimpan.' })
      router.refresh()
    } else {
      const data = await res.json()
      setMessage({ ok: false, text: data.error || 'Gagal menyimpan branding' })
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="brand-name" className="block text-sm font-medium text-gray-700 mb-1">
          Nama tampilan
        </label>
        <input
          id="brand-name"
          type="text"
          maxLength={60}
          value={brandName}
          onChange={(e) => setBrandName(e.target.value)}
          placeholder={teamName}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
        />
        <p className="text-xs text-gray-500 mt-1">Kosongkan untuk memakai nama tim.</p>
      </div>
      <div>
        <label htmlFor="brand-color" className="block text-sm font-medium text-gray-700 mb-1">
          Warna aksen
        </label>
        <input
          id="brand-color"
          type="color"
          value={brandColor}
          onChange={(e) => setBrandColor(e.target.value)}
          className="h-10 w-20 border border-gray-300 rounded-lg p-1 bg-white cursor-pointer"
        />
      </div>
      {message && (
        <p role="status" className={`text-sm ${message.ok ? 'text-green-700' : 'text-red-600'}`}>
          {message.text}
        </p>
      )}
      <button
        type="submit"
        disabled={saving}
        className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
      >
        {saving ? 'Menyimpan...' : 'Simpan Branding'}
      </button>
    </form>
  )
}
