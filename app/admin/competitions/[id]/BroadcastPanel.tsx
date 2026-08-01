'use client'

import { useState } from 'react'

type Props = { competitionId: string; participantCount: number }

export default function BroadcastPanel({ competitionId, participantCount }: Props) {
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<{ sent?: number; error?: string } | null>(null)

  const handleSend = async () => {
    if (message.trim().length < 5) {
      setResult({ error: 'Pesan minimal 5 karakter' })
      return
    }
    setLoading(true)
    setResult(null)
    const res = await fetch(`/api/admin/competitions/${competitionId}/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    })
    setLoading(false)
    const data = await res.json()
    if (res.ok) {
      setResult({ sent: data.data.sent })
      setMessage('')
    } else {
      setResult({ error: data.error || 'Gagal mengirim' })
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold rounded-xl transition-colors"
      >
        📢 Kirim Pengumuman
      </button>
    )
  }

  return (
    <div className="bg-purple-50 border border-purple-200 rounded-2xl p-5 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-purple-800">📢 Broadcast Pengumuman</h3>
          <p className="text-xs text-purple-500 mt-0.5">
            Akan dikirim ke {participantCount} peserta sebagai notifikasi
          </p>
        </div>
        <button
          onClick={() => {
            setOpen(false)
            setResult(null)
          }}
          className="text-purple-400 hover:text-purple-700 text-lg leading-none"
        >
          ×
        </button>
      </div>

      <textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        maxLength={300}
        rows={3}
        placeholder="Tulis pengumuman... (contoh: Match babak semifinal dimulai pukul 15.00 WIB)"
        className="w-full px-3 py-2 border border-purple-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-purple-400 resize-none"
      />
      <div className="flex items-center justify-between">
        <span className="text-xs text-purple-400">{message.length}/300 karakter</span>

        {result?.sent !== undefined && (
          <span className="text-xs text-green-700 font-medium">
            ✓ Terkirim ke {result.sent} peserta
          </span>
        )}
        {result?.error && <span className="text-xs text-red-600">{result.error}</span>}

        <button
          onClick={handleSend}
          disabled={loading || message.trim().length < 5}
          className="px-4 py-1.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
        >
          {loading ? 'Mengirim...' : 'Kirim Sekarang'}
        </button>
      </div>
    </div>
  )
}
