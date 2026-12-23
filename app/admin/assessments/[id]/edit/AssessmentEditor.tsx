'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import StatusBadge from '@/components/StatusBadge'

type Category = { id: string; name: string; icon: string; color: string }
type Question = {
  id: string
  content: string
  type: string
  difficulty: string
  points: number
  category: Category
}
type Kelas = { id: string; name: string; nickname: string | null; schoolName: string }
type Assessment = {
  id: string
  title: string
  description: string | null
  type: string
  status: string
  windowStart: string
  windowEnd: string
  durationMinutes: number
  shuffleQuestions: boolean
  shuffleOptions: boolean
  blockCopyPaste: boolean
  detectTabSwitch: boolean
}

type Props = {
  assessment: Assessment
  initialQuestions: Question[]
  initialBankQuestions: Question[]
  categories: Category[]
  kelasList: Kelas[]
  initialTargetKelasIds: string[]
}

const diffLabel: Record<string, string> = { EASY: 'Mudah', MEDIUM: 'Sedang', HARD: 'Sulit' }
const typeLabel: Record<string, string> = {
  MULTIPLE_CHOICE: 'PG',
  TRUE_FALSE: 'B/S',
  SHORT_ANSWER: 'Isian',
}

function toLocalInput(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function AssessmentEditor({
  assessment,
  initialQuestions,
  initialBankQuestions,
  categories,
  kelasList,
  initialTargetKelasIds,
}: Props) {
  const router = useRouter()

  // ── Metadata ──────────────────────────────────────────────────────────────
  const [title, setTitle] = useState(assessment.title)
  const [description, setDescription] = useState(assessment.description ?? '')
  const [type, setType] = useState(assessment.type)
  const [windowStart, setWindowStart] = useState(toLocalInput(assessment.windowStart))
  const [windowEnd, setWindowEnd] = useState(toLocalInput(assessment.windowEnd))
  const [durationMinutes, setDurationMinutes] = useState(assessment.durationMinutes)
  const [shuffleQuestions, setShuffleQuestions] = useState(assessment.shuffleQuestions)
  const [shuffleOptions, setShuffleOptions] = useState(assessment.shuffleOptions)
  const [blockCopyPaste, setBlockCopyPaste] = useState(assessment.blockCopyPaste)
  const [detectTabSwitch, setDetectTabSwitch] = useState(assessment.detectTabSwitch)
  const [status, setStatus] = useState(assessment.status)
  const [savingMeta, setSavingMeta] = useState(false)
  const [metaMsg, setMetaMsg] = useState('')

  // ── Target Kelas ──────────────────────────────────────────────────────────
  const [targetKelasIds, setTargetKelasIds] = useState<string[]>(initialTargetKelasIds)
  const [savingTargets, setSavingTargets] = useState(false)
  const [targetMsg, setTargetMsg] = useState('')

  // ── Soal ──────────────────────────────────────────────────────────────────
  const [questions, setQuestions] = useState<Question[]>(initialQuestions)
  const [bankQuestions, setBankQuestions] = useState<Question[]>(initialBankQuestions)
  const [filterCat, setFilterCat] = useState('')
  const [filterDiff, setFilterDiff] = useState('')
  const [filterQ, setFilterQ] = useState('')
  const [savingQuestions, setSavingQuestions] = useState(false)
  const [questionsDirty, setQuestionsDirty] = useState(false)
  const [questionMsg, setQuestionMsg] = useState('')

  const [publishing, setPublishing] = useState(false)
  const [publishError, setPublishError] = useState('')

  const isDraft = status === 'DRAFT'
  const isPublished = status === 'PUBLISHED'
  // Sesi live belum mendukung soal isian (lihat assessmentHasShortAnswer) — server
  // tetap menolak, ini cuma supaya tombol yang pasti gagal tidak ditawarkan.
  const hasShortAnswer = questions.some((q) => q.type === 'SHORT_ANSWER')

  const filteredBank = useMemo(() => {
    const inAssessment = new Set(questions.map((q) => q.id))
    return bankQuestions.filter((q) => {
      if (inAssessment.has(q.id)) return false
      if (filterCat && q.category.id !== filterCat) return false
      if (filterDiff && q.difficulty !== filterDiff) return false
      if (filterQ && !q.content.toLowerCase().includes(filterQ.toLowerCase())) return false
      return true
    })
  }, [bankQuestions, questions, filterCat, filterDiff, filterQ])

  const saveMeta = async () => {
    setSavingMeta(true)
    setMetaMsg('')
    const res = await fetch(`/api/admin/assessments/${assessment.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        description: description || null,
        type,
        windowStart: new Date(windowStart).toISOString(),
        windowEnd: new Date(windowEnd).toISOString(),
        durationMinutes,
        shuffleQuestions,
        shuffleOptions,
        blockCopyPaste,
        detectTabSwitch,
      }),
    })
    const data = await res.json()
    setSavingMeta(false)
    if (!res.ok) {
      setMetaMsg(data.error)
      return
    }
    setMetaMsg('Tersimpan')
    setTimeout(() => setMetaMsg(''), 2000)
    router.refresh()
  }

  const toggleKelas = (kelasId: string) => {
    setTargetKelasIds((prev) =>
      prev.includes(kelasId) ? prev.filter((id) => id !== kelasId) : [...prev, kelasId]
    )
  }

  const saveTargets = async () => {
    setSavingTargets(true)
    setTargetMsg('')
    const res = await fetch(`/api/admin/assessments/${assessment.id}/targets`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kelasIds: targetKelasIds }),
    })
    const data = await res.json()
    setSavingTargets(false)
    if (!res.ok) {
      setTargetMsg(data.error)
      return
    }
    setTargetMsg('Tersimpan')
    setTimeout(() => setTargetMsg(''), 2000)
  }

  const addQuestion = (q: Question) => {
    setQuestions((prev) => [...prev, q])
    setQuestionsDirty(true)
  }

  const removeQuestion = (questionId: string) => {
    const removed = questions.find((q) => q.id === questionId)
    setQuestions((prev) => prev.filter((q) => q.id !== questionId))
    if (removed) setBankQuestions((prev) => [removed, ...prev])
    setQuestionsDirty(true)
  }

  const saveQuestions = async () => {
    setSavingQuestions(true)
    setQuestionMsg('')
    const res = await fetch(`/api/admin/assessments/${assessment.id}/questions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        questions: questions.map((q) => ({ questionId: q.id, points: q.points })),
      }),
    })
    const data = await res.json()
    setSavingQuestions(false)
    if (!res.ok) {
      setQuestionMsg(data.error)
      return
    }
    setQuestionsDirty(false)
    setQuestionMsg('Daftar soal tersimpan')
    setTimeout(() => setQuestionMsg(''), 2000)
  }

  const publish = async () => {
    setPublishing(true)
    setPublishError('')
    const res = await fetch(`/api/admin/assessments/${assessment.id}/publish`, { method: 'POST' })
    const data = await res.json()
    setPublishing(false)
    if (!res.ok) {
      setPublishError(data.error)
      return
    }
    setStatus('PUBLISHED')
  }

  const close = async () => {
    if (!confirm('Tutup ujian ini? Siswa tidak akan bisa memulai attempt baru.')) return
    setPublishing(true)
    const res = await fetch(`/api/admin/assessments/${assessment.id}/close`, { method: 'POST' })
    setPublishing(false)
    if (res.ok) setStatus('CLOSED')
  }

  return (
    <div className="space-y-6">
      {/* ── Metadata ────────────────────────────────────────────────────── */}
      <div className="bg-white border border-gray-200 rounded-xl p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="font-semibold text-gray-800 text-sm">Detail Ujian</p>
          <div className="flex items-center gap-2">
            {metaMsg && <span className="text-xs text-green-600">{metaMsg}</span>}
            {isPublished && (
              <>
                <Link
                  href={`/admin/assessments/${assessment.id}/grading`}
                  className="text-xs font-semibold text-gray-700 border border-gray-300 hover:bg-gray-50 px-3 py-1.5 rounded-lg"
                >
                  Penilaian Isian Singkat
                </Link>
                {hasShortAnswer ? (
                  <span className="text-xs text-gray-500">
                    Sesi live tidak tersedia (ada soal isian)
                  </span>
                ) : (
                  <Link
                    href={`/admin/assessments/${assessment.id}/live`}
                    className="text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 px-3 py-1.5 rounded-lg"
                  >
                    Mulai Sesi Live
                  </Link>
                )}
              </>
            )}
            {isDraft ? (
              <button
                onClick={publish}
                disabled={publishing}
                className="text-xs font-semibold text-white bg-green-600 hover:bg-green-700 disabled:opacity-50 px-3 py-1.5 rounded-lg"
              >
                {publishing ? 'Memproses…' : 'Publikasikan'}
              </button>
            ) : isPublished ? (
              <button
                onClick={close}
                disabled={publishing}
                className="text-xs font-semibold text-red-600 border border-red-200 hover:bg-red-50 disabled:opacity-50 px-3 py-1.5 rounded-lg"
              >
                Tutup Ujian
              </button>
            ) : (
              <span className="text-xs text-gray-400">Ujian sudah ditutup</span>
            )}
          </div>
        </div>
        {publishError && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">
            {publishError}
          </p>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-gray-700 mb-1">Judul</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={!isDraft}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm disabled:bg-gray-50"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-gray-700 mb-1">Deskripsi</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={!isDraft}
              rows={2}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm resize-none disabled:bg-gray-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Tipe</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              disabled={!isDraft}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white disabled:bg-gray-50"
            >
              <option value="PRETEST">Pretest</option>
              <option value="POSTTEST">Posttest</option>
              <option value="HARIAN">Ujian Harian</option>
              <option value="AKHIR_SEMESTER">Ujian Akhir Semester</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Durasi (menit)</label>
            <input
              type="number"
              min={1}
              max={300}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Jendela Mulai</label>
            <input
              type="datetime-local"
              value={windowStart}
              onChange={(e) => setWindowStart(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Jendela Selesai</label>
            <input
              type="datetime-local"
              value={windowEnd}
              onChange={(e) => setWindowEnd(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-3">
          {(
            [
              { label: 'Acak urutan soal', value: shuffleQuestions, setter: setShuffleQuestions },
              { label: 'Acak pilihan jawaban', value: shuffleOptions, setter: setShuffleOptions },
              { label: 'Blokir copy-paste', value: blockCopyPaste, setter: setBlockCopyPaste },
              { label: 'Deteksi pindah tab', value: detectTabSwitch, setter: setDetectTabSwitch },
            ] satisfies { label: string; value: boolean; setter: (v: boolean) => void }[]
          ).map(({ label, value, setter }) => (
            <label key={label} className="flex items-center gap-2 text-xs text-gray-700">
              <input
                type="checkbox"
                checked={value}
                onChange={(e) => setter(e.target.checked)}
                className="w-4 h-4 rounded border-gray-300 text-brand-600"
              />
              {label}
            </label>
          ))}
        </div>
        <button
          onClick={saveMeta}
          disabled={savingMeta}
          className="mt-3 text-xs font-medium text-white bg-gray-700 hover:bg-gray-800 disabled:opacity-50 px-3 py-1.5 rounded-lg"
        >
          {savingMeta ? 'Menyimpan…' : 'Simpan Detail'}
        </button>
      </div>

      {/* ── Target Kelas ────────────────────────────────────────────────── */}
      <div className="bg-white border border-gray-200 rounded-xl p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="font-semibold text-gray-800 text-sm">
            Kelas Target ({targetKelasIds.length})
          </p>
          <div className="flex items-center gap-2">
            {targetMsg && <span className="text-xs text-green-600">{targetMsg}</span>}
            <button
              onClick={saveTargets}
              disabled={savingTargets}
              className="text-xs font-medium text-white bg-gray-700 hover:bg-gray-800 disabled:opacity-50 px-3 py-1.5 rounded-lg"
            >
              {savingTargets ? 'Menyimpan…' : 'Simpan Target'}
            </button>
          </div>
        </div>
        {kelasList.length === 0 ? (
          <p className="text-xs text-gray-400">Belum ada kelas. Buat kelas terlebih dahulu.</p>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
            {kelasList.map((k) => (
              <label
                key={k.id}
                className="flex items-center gap-2 text-xs text-gray-700 border border-gray-200 rounded-lg px-2 py-1.5 cursor-pointer hover:bg-gray-50"
              >
                <input
                  type="checkbox"
                  checked={targetKelasIds.includes(k.id)}
                  onChange={() => toggleKelas(k.id)}
                  className="w-4 h-4 rounded border-gray-300 text-brand-600"
                />
                <span className="truncate">
                  {k.nickname ?? k.name}{' '}
                  <span className="text-gray-400">
                    ({k.name} · {k.schoolName})
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* ── Soal ────────────────────────────────────────────────────────── */}
      <div className="flex gap-4" style={{ height: 'calc(100vh - 420px)', minHeight: '480px' }}>
        <div className="w-5/12 flex flex-col bg-white border border-gray-200 rounded-xl overflow-hidden min-h-0">
          <div className="p-3 border-b border-gray-100">
            <p className="font-semibold text-gray-800 text-sm mb-2">
              Bank Soal ({filteredBank.length})
            </p>
            <p className="text-xs text-gray-400 mb-2">
              Soal Isian Singkat butuh penilaian manual setelah siswa submit (lihat halaman
              Penilaian setelah ujian dipublikasikan).
            </p>
            <div className="space-y-2">
              <input
                value={filterQ}
                onChange={(e) => setFilterQ(e.target.value)}
                placeholder="Cari soal..."
                className="w-full px-2 py-1.5 border border-gray-300 rounded-lg text-xs"
              />
              <div className="flex gap-1.5">
                <select
                  value={filterCat}
                  onChange={(e) => setFilterCat(e.target.value)}
                  className="flex-1 min-w-0 px-2 py-1.5 border border-gray-300 rounded-lg text-xs bg-white"
                >
                  <option value="">Semua Kategori</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.icon} {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={filterDiff}
                  onChange={(e) => setFilterDiff(e.target.value)}
                  className="px-2 py-1.5 border border-gray-300 rounded-lg text-xs bg-white"
                >
                  <option value="">Semua</option>
                  <option value="EASY">Mudah</option>
                  <option value="MEDIUM">Sedang</option>
                  <option value="HARD">Sulit</option>
                </select>
              </div>
            </div>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-gray-50">
            {filteredBank.map((q) => (
              <div key={q.id} className="px-3 py-2.5 hover:bg-gray-50 flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-gray-800 line-clamp-2">{q.content}</p>
                  <div className="flex gap-1.5 mt-1 flex-wrap">
                    <span
                      className="text-xs px-1.5 py-0.5 rounded"
                      style={{ background: `${q.category.color}20`, color: q.category.color }}
                    >
                      {q.category.icon} {q.category.name}
                    </span>
                    <StatusBadge
                      status={q.difficulty}
                      variant="tag"
                      label={diffLabel[q.difficulty]}
                    />
                    <span className="text-xs text-gray-400">
                      {typeLabel[q.type]} · {q.points}p
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => addQuestion(q)}
                  disabled={!isDraft}
                  className="text-xs font-medium text-brand-600 hover:text-brand-800 border border-brand-300 px-2 py-1 rounded-lg hover:bg-brand-50 disabled:opacity-40 flex-shrink-0"
                >
                  + Tambah
                </button>
              </div>
            ))}
            {filteredBank.length === 0 && (
              <p className="text-center text-gray-400 text-xs py-10">Tidak ada soal yang cocok.</p>
            )}
          </div>
        </div>

        <div className="flex-1 flex flex-col bg-white border border-gray-200 rounded-xl overflow-hidden min-h-0">
          <div className="p-3 border-b border-gray-100 flex items-center justify-between">
            <p className="font-semibold text-gray-800 text-sm">Soal Ujian ({questions.length})</p>
            <div className="flex items-center gap-2">
              {questionMsg && <span className="text-xs text-green-600">{questionMsg}</span>}
              <button
                onClick={saveQuestions}
                disabled={savingQuestions || !questionsDirty || !isDraft}
                className="text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-40 px-3 py-1.5 rounded-lg"
              >
                {savingQuestions ? 'Menyimpan…' : 'Simpan Soal'}
              </button>
            </div>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-gray-50">
            {questions.map((q, idx) => (
              <div key={q.id} className="px-3 py-2.5 flex items-start gap-2.5 hover:bg-gray-50">
                <span className="w-5 h-5 rounded-full bg-gray-100 text-gray-500 text-xs flex items-center justify-center flex-shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-gray-800 line-clamp-2">{q.content}</p>
                  <div className="flex gap-1.5 mt-1 flex-wrap">
                    <span
                      className="text-xs px-1.5 py-0.5 rounded"
                      style={{ background: `${q.category.color}20`, color: q.category.color }}
                    >
                      {q.category.icon} {q.category.name}
                    </span>
                    <StatusBadge
                      status={q.difficulty}
                      variant="tag"
                      label={diffLabel[q.difficulty]}
                    />
                    <span className="text-xs text-gray-400">
                      {typeLabel[q.type]} · {q.points}p
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => removeQuestion(q.id)}
                  disabled={!isDraft}
                  className="text-xs text-red-400 hover:text-red-600 px-2 py-1 rounded hover:bg-red-50 flex-shrink-0 disabled:opacity-40"
                >
                  Hapus
                </button>
              </div>
            ))}
            {questions.length === 0 && (
              <p className="text-center text-gray-400 text-xs py-10">
                Belum ada soal. Tambahkan dari bank soal di kiri.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
