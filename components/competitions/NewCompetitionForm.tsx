'use client'

import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import useSWR from 'swr'
import type { CompetitionType, CompetitionFormat } from '@prisma/client'
import { fetcher } from '@/lib/fetcher'

const selectClass =
  'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-500'
const labelClass = 'block text-sm font-medium text-gray-700 mb-1'

type QuizOption = { id: string; name: string; _count: { stages: number } }
type KelasOption = {
  id: string
  name: string
  nickname: string | null
  school: { name: string }
  _count: { students: number }
}

type Props = {
  /** Diisi saat ketua tim membuat kompetisi timnya: daftar paket kuis publik.
   *  Kosong = form admin, yang memuat semua paket & kelas dari API admin. */
  teamQuizzes?: QuizOption[]
}

export default function NewCompetitionForm({ teamQuizzes }: Props) {
  const asTeam = teamQuizzes !== undefined
  const backHref = asTeam ? '/team' : '/admin/competitions'
  const router = useRouter()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [type, setType] = useState<CompetitionType>('INDIVIDUAL')
  const [format, setFormat] = useState<CompetitionFormat>('SINGLE_ELIMINATION')
  const [quizId, setQuizId] = useState('')
  const [timePerQuestion, setTimePerQuestion] = useState(30)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [selectedKelasIds, setSelectedKelasIds] = useState<string[]>([])

  // Muat daftar paket kuis hanya saat tipe QUIZ dipilih — SWR cache key kondisional,
  // jadi kalau form ini dibuka lagi dalam sesi yang sama, daftarnya sudah di-cache.
  const { data: quizData } = useSWR<{ data?: QuizOption[] }>(
    type === 'QUIZ' && !asTeam ? '/api/admin/quizzes' : null,
    fetcher
  )
  const quizOptions = teamQuizzes ?? quizData?.data ?? []

  // Muat daftar kelas hanya saat tipe TEAM dipilih — dipakai untuk membuat
  // tim otomatis dari roster kelas (mis. class meeting antar kelas).
  const { data: kelasData } = useSWR<{ data?: KelasOption[] }>(
    type === 'TEAM' && !asTeam ? '/api/admin/kelas' : null,
    fetcher
  )
  const kelasOptions = kelasData?.data ?? []

  const toggleKelas = (id: string) => {
    setSelectedKelasIds((prev) =>
      prev.includes(id) ? prev.filter((k) => k !== id) : [...prev, id]
    )
  }

  const handleTypeChange = (t: CompetitionType) => setType(t)

  // State untuk preview & upload poster
  const [posterPreview, setPosterPreview] = useState<string | null>(null)
  const [posterData, setPosterData] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handlePosterChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      setError('Ukuran poster maksimal 5 MB')
      return
    }
    const reader = new FileReader()
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string
      setPosterPreview(dataUrl)
      setPosterData(dataUrl)
    }
    reader.readAsDataURL(file)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    // 1. Buat kompetisi dulu
    const body: Record<string, unknown> = {
      name,
      description: description || undefined,
      type,
      format,
      asTeam,
    }
    if (type === 'QUIZ') {
      body.quizId = quizId
      body.timePerQuestion = timePerQuestion
    }

    const res = await fetch('/api/competitions/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

    if (!res.ok) {
      const data = await res.json()
      setError(data.error || 'Gagal membuat kompetisi')
      setLoading(false)
      return
    }

    const { data: competition } = await res.json()

    // 2. Buat tim dari kelas yang dipilih (kalau ada) — anggota tim
    // langsung berisi seluruh siswa kelas tsb, siap didaftarkan ke kompetisi.
    if (type === 'TEAM' && selectedKelasIds.length > 0) {
      const failedKelas: string[] = []
      for (const kelasId of selectedKelasIds) {
        const teamRes = await fetch('/api/teams/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kelasId }),
        })
        if (!teamRes.ok) {
          const teamData = await teamRes.json()
          const kelas = kelasOptions.find((k) => k.id === kelasId)
          failedKelas.push(`${kelas?.name ?? kelasId}: ${teamData.error}`)
        }
      }
      if (failedKelas.length > 0) {
        setError(
          `Kompetisi berhasil dibuat, tapi sebagian tim gagal dibuat:\n${failedKelas.join('\n')}`
        )
        setLoading(false)
        return
      }
    }

    // 3. Upload poster jika ada
    if (posterData && competition?.id) {
      const posterRes = await fetch(`/api/competitions/${competition.id}/poster`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageData: posterData }),
      })
      if (!posterRes.ok) {
        // Kompetisi sudah dibuat, hanya posternya yang gagal — tetap lanjut
        setError('Kompetisi berhasil dibuat, tapi poster gagal diupload. Coba upload lagi nanti.')
        setLoading(false)
        return
      }
    }

    setLoading(false)
    router.push(asTeam ? `/team/competitions/${competition.id}` : backHref)
    router.refresh()
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <Link href={backHref} className="text-sm text-gray-400 hover:text-gray-600">
          ← Kembali
        </Link>
      </div>

      {/* ─── Poster Upload ───────────────────────────────────────────── */}
      <div>
        <label className={labelClass}>
          Poster Kompetisi <span className="text-gray-400 font-normal">(opsional)</span>
        </label>
        <div
          onClick={() => fileInputRef.current?.click()}
          className="relative cursor-pointer group border-2 border-dashed border-gray-300 hover:border-brand-400 rounded-xl overflow-hidden transition-colors"
          style={{ aspectRatio: '16/9', maxHeight: 200 }}
        >
          {posterPreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={posterPreview} alt="Preview poster" className="w-full h-full object-cover" />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-gray-400 group-hover:text-brand-500 transition-colors">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="w-8 h-8"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M13.5 12h.008M3 16.5V18a.75.75 0 00.75.75h16.5A.75.75 0 0021 18V6a.75.75 0 00-.75-.75H3.75A.75.75 0 003 6v10.5z"
                />
              </svg>
              <span className="text-sm font-medium">Klik untuk pilih gambar</span>
              <span className="text-xs">Rasio 16:9 · Maks 5 MB · JPG/PNG</span>
            </div>
          )}
          {posterPreview && (
            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              <span className="text-white text-sm font-medium">Ganti Poster</span>
            </div>
          )}
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handlePosterChange}
        />
      </div>

      {/* ─── Nama ────────────────────────────────────────────────────── */}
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
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          placeholder="Contoh: Turnamen Musim Panas 2026"
        />
      </div>

      {/* ─── Deskripsi ───────────────────────────────────────────────── */}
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
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none"
          placeholder="Jelaskan kompetisi ini secara singkat: hadiah, persyaratan, tanggal, dll."
        />
        <p className="text-xs text-gray-400 mt-1 text-right">{description.length}/500</p>
      </div>

      {/* ─── Tipe & Format ───────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="type" className={labelClass}>
            Tipe Kompetisi
          </label>
          <select
            id="type"
            value={type}
            onChange={(e) => handleTypeChange(e.target.value as CompetitionType)}
            className={selectClass}
          >
            <option value="INDIVIDUAL">Perorangan</option>
            <option value="TEAM">Tim</option>
            <option value="QUIZ">Turnamen Kuis</option>
          </select>
        </div>
        <div>
          <label htmlFor="format" className={labelClass}>
            Format
          </label>
          <select
            id="format"
            value={format}
            onChange={(e) => setFormat(e.target.value as CompetitionFormat)}
            className={selectClass}
          >
            <option value="SINGLE_ELIMINATION">Sistem Gugur</option>
            <option value="ROUND_ROBIN">Round Robin</option>
            <option value="DOUBLE_ELIMINATION">Double Elimination</option>
            <option value="SWISS">Swiss</option>
            <option value="HYBRID" disabled>
              Hybrid (belum tersedia)
            </option>
          </select>
        </div>
      </div>

      {/* ─── Field khusus TEAM ───────────────────────────────────────── */}
      {type === 'TEAM' && !asTeam && (
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
          <label className={labelClass}>
            Buat tim dari kelas{' '}
            <span className="text-gray-400 font-normal">(opsional, mis. untuk class meeting)</span>
          </label>
          {kelasOptions.length === 0 && (
            <p className="text-sm text-gray-400">
              Belum ada kelas.{' '}
              <Link href="/admin/kelas" className="text-brand-600 hover:underline">
                Tambahkan kelas
              </Link>{' '}
              dulu kalau ingin membuat tim otomatis dari roster kelas.
            </p>
          )}
          <div className="space-y-1 max-h-56 overflow-y-auto">
            {kelasOptions.map((k) => (
              <label
                key={k.id}
                className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white cursor-pointer text-sm"
              >
                <input
                  type="checkbox"
                  checked={selectedKelasIds.includes(k.id)}
                  onChange={() => toggleKelas(k.id)}
                  className="rounded border-gray-300"
                />
                <span className="text-gray-800">{k.name}</span>
                {k.nickname && <span className="text-xs text-brand-600">({k.nickname})</span>}
                <span className="text-xs text-gray-400 ml-auto flex-shrink-0">
                  {k.school.name} · {k._count.students} siswa
                </span>
              </label>
            ))}
          </div>
          {selectedKelasIds.length > 0 && (
            <p className="text-xs text-gray-500 mt-2">
              {selectedKelasIds.length} tim akan dibuat otomatis setelah kompetisi tersimpan.
            </p>
          )}
        </div>
      )}

      {/* ─── Field khusus QUIZ ───────────────────────────────────────── */}
      {type === 'QUIZ' && (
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
              className={selectClass}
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
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>
        </div>
      )}

      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 whitespace-pre-line">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="w-full py-2.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-semibold rounded-lg transition-colors"
      >
        {loading ? 'Menyimpan...' : 'Buat Kompetisi'}
      </button>
    </form>
  )
}
