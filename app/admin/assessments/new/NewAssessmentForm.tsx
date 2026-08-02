'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

const inputClass =
  'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500'
const labelClass = 'block text-sm font-medium text-gray-700 mb-1'

export default function NewAssessmentForm() {
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [type, setType] = useState('HARIAN')
  const [windowStart, setWindowStart] = useState('')
  const [windowEnd, setWindowEnd] = useState('')
  const [durationMinutes, setDurationMinutes] = useState(60)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    const res = await fetch('/api/admin/assessments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        description: description || undefined,
        type,
        windowStart: new Date(windowStart).toISOString(),
        windowEnd: new Date(windowEnd).toISOString(),
        durationMinutes,
      }),
    })
    const data = await res.json()
    setLoading(false)

    if (!res.ok) {
      setError(data.error)
      return
    }

    router.push(`/admin/assessments/${data.data.id}/edit`)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <label className={labelClass}>
          Judul <span className="text-red-400">*</span>
        </label>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          className={inputClass}
          placeholder="Contoh: Ujian Harian Bab 3 — Matematika"
        />
      </div>
      <div>
        <label className={labelClass}>
          Deskripsi <span className="text-gray-400 font-normal">(opsional)</span>
        </label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          className={`${inputClass} resize-none`}
          maxLength={500}
        />
      </div>
      <div>
        <label className={labelClass}>Tipe Ujian</label>
        <select value={type} onChange={(e) => setType(e.target.value)} className={inputClass}>
          <option value="PRETEST">Pretest</option>
          <option value="POSTTEST">Posttest</option>
          <option value="HARIAN">Ujian Harian</option>
          <option value="AKHIR_SEMESTER">Ujian Akhir Semester</option>
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>
            Jendela Mulai <span className="text-red-400">*</span>
          </label>
          <input
            type="datetime-local"
            value={windowStart}
            onChange={(e) => setWindowStart(e.target.value)}
            required
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass}>
            Jendela Selesai <span className="text-red-400">*</span>
          </label>
          <input
            type="datetime-local"
            value={windowEnd}
            onChange={(e) => setWindowEnd(e.target.value)}
            required
            className={inputClass}
          />
        </div>
      </div>
      <p className="text-xs text-gray-400 -mt-3">
        Siswa boleh klik &ldquo;Mulai&rdquo; kapan saja dalam rentang ini.
      </p>
      <div>
        <label className={labelClass}>Durasi Pengerjaan (menit)</label>
        <input
          type="number"
          min={1}
          max={300}
          value={durationMinutes}
          onChange={(e) => setDurationMinutes(Number(e.target.value))}
          className={inputClass}
        />
        <p className="text-xs text-gray-400 mt-1">
          Timer personal dimulai saat siswa klik &ldquo;Mulai&rdquo;, terpisah dari jendela waktu di
          atas.
        </p>
      </div>

      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => router.back()}
          className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-600 hover:bg-gray-50"
        >
          Batal
        </button>
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg"
        >
          {loading ? 'Membuat...' : 'Buat & Tambah Soal →'}
        </button>
      </div>
    </form>
  )
}
