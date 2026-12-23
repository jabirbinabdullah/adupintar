'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import useSWR from 'swr'
import type { Competition } from '@prisma/client'
import { fetcher } from '@/lib/fetcher'

const labelClass = 'block text-sm font-medium text-gray-700 mb-1'
const inputClass =
  'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500'

type QuizOption = { id: string; name: string; _count: { stages: number } }
type Props = {
  competition: Competition
  backHref: string
  /** Paket kuis publik untuk ketua tim. Kosong = admin, muat dari API admin. */
  teamQuizzes?: QuizOption[]
}

export default function EditCompetitionForm({ competition, backHref, teamQuizzes }: Props) {
  const router = useRouter()
  const [name, setName] = useState(competition.name)
  const [description, setDescription] = useState(competition.description ?? '')
  const [quizId, setQuizId] = useState(competition.quizId ?? '')
  const [timePerQuestion, setTimePerQuestion] = useState(competition.timePerQuestion ?? 30)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  // Muat paket kuis hanya jika tipe QUIZ — key SWR sama dengan NewCompetitionForm,
  // jadi cache-nya bisa dibagi kalau admin baru saja membuka form lain di sesi yang sama.
  const { data: quizData } = useSWR<{ data?: QuizOption[] }>(
    competition.type === 'QUIZ' && !teamQuizzes ? '/api/admin/quizzes' : null,
    fetcher
  )
  const quizOptions = teamQuizzes ?? quizData?.data ?? []

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    const body: Record<string, unknown> = {
      name,
      description: description || null,
    }
    if (competition.type === 'QUIZ') {
      body.quizId = quizId || null
      body.timePerQuestion = timePerQuestion
    }

    const res = await fetch(`/api/competitions/${competition.id}/edit`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

    setLoading(false)
    if (!res.ok) {
      const data = await res.json()
      setError(data.error || 'Gagal menyimpan perubahan')
      return
    }

    router.push(backHref)
    router.refresh()
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <Link href={backHref} className="text-sm text-gray-400 hover:text-gray-600">
          ← Kembali
        </Link>
      </div>

      {/* Tipe & Format — read-only, tidak bisa diubah setelah dibuat */}
      <div className="grid grid-cols-2 gap-4 bg-gray-50 rounded-xl p-4 border border-gray-100">
        <div>
          <p className={labelClass}>Tipe Kompetisi</p>
          <p className="text-sm text-gray-500">{competition.type}</p>
        </div>
        <div>
          <p className={labelClass}>Format</p>
          <p className="text-sm text-gray-500">{competition.format}</p>
        </div>
      </div>

      <div>
        <label htmlFor="name" className={labelClass}>
          Nama Kompetisi
        </label>
        <input
          id="name"
          type="text"
          value={name}
          required
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
          placeholder="Contoh: Turnamen Musim Panas 2026"
        />
      </div>

      <div>
        <label htmlFor="description" className={labelClass}>
          Deskripsi <span className="text-gray-400 font-normal">(opsional)</span>
        </label>
        <textarea
          id="description"
          value={description}
          rows={3}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={500}
          className={`${inputClass} resize-none`}
          placeholder="Jelaskan kompetisi ini secara singkat: hadiah, persyaratan, tanggal, dll."
        />
        <p className="text-xs text-gray-400 mt-1 text-right">{description.length}/500</p>
      </div>

      {competition.type === 'QUIZ' && (
        <div className="grid grid-cols-2 gap-4 bg-orange-50 border border-orange-100 rounded-xl p-4">
          <div>
            <label htmlFor="quizId" className={labelClass}>
              Kuis
            </label>
            <select
              id="quizId"
              value={quizId}
              required
              onChange={(e) => setQuizId(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="">-- Pilih Paket Kuis --</option>
              {quizOptions.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name} ({q._count.stages} tahap)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tpq" className={labelClass}>
              Waktu per Pertanyaan (detik)
            </label>
            <input
              id="tpq"
              type="number"
              min={10}
              max={120}
              value={timePerQuestion}
              onChange={(e) => setTimePerQuestion(Number(e.target.value))}
              className={inputClass}
            />
          </div>
        </div>
      )}

      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="w-full py-2.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-semibold rounded-lg transition-colors"
      >
        {loading ? 'Menyimpan...' : 'Simpan Perubahan'}
      </button>
    </form>
  )
}
