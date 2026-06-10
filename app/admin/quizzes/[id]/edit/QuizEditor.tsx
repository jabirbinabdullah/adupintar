'use client'

import { useState, useCallback } from 'react'

type Category = { id: string; name: string; icon: string; color: string }
type Question = {
  id: string
  content: string
  type: string
  difficulty: string
  points: number
  options: string[] | null
  correctAnswer: string
  imageUrl: string | null
  category: Category
  timesAnswered: number
  timesCorrect: number
}
type StageQuestion = { id: string; order: number; question: Question }
type StageType = 'WAJIB' | 'REBUTAN' | 'LEMPARAN' | 'CHALLENGE'
type Stage = {
  id: string
  name: string
  type: StageType
  order: number
  description: string | null
  timePerQuestion: number
  pointsCorrect: number
  pointsWrong: number
  pointsPass: number
  questions: StageQuestion[]
}
type Quiz = { id: string; name: string; shuffleQuestions: boolean; shuffleOptions: boolean }

const diffColor: Record<string, string> = {
  EASY: 'bg-green-100 text-green-700',
  MEDIUM: 'bg-yellow-100 text-yellow-700',
  HARD: 'bg-red-100 text-red-700',
}
const diffLabel: Record<string, string> = { EASY: 'Mudah', MEDIUM: 'Sedang', HARD: 'Sulit' }
const typeLabel: Record<string, string> = {
  MULTIPLE_CHOICE: 'PG',
  TRUE_FALSE: 'B/S',
  SHORT_ANSWER: 'Isian',
}
const stageTypeLabel: Record<StageType, string> = {
  WAJIB: 'Wajib',
  REBUTAN: 'Rebutan',
  LEMPARAN: 'Lemparan',
  CHALLENGE: 'Challenge',
}
const stageTypeColor: Record<StageType, string> = {
  WAJIB: 'bg-blue-100 text-blue-700',
  REBUTAN: 'bg-orange-100 text-orange-700',
  LEMPARAN: 'bg-purple-100 text-purple-700',
  CHALLENGE: 'bg-red-100 text-red-700',
}

type Props = {
  quiz: Quiz
  initialBankQuestions: Question[]
  categories: Category[]
  initialStages: Stage[]
}

export default function QuizEditor({
  quiz,
  initialBankQuestions,
  categories,
  initialStages,
}: Props) {
  const [stages, setStages] = useState<Stage[]>(initialStages)
  const [activeStageId, setActiveStageId] = useState<string | null>(initialStages[0]?.id ?? null)
  const [bankQuestions, setBankQuestions] = useState(initialBankQuestions)
  const [filterCat, setFilterCat] = useState('')
  const [filterDiff, setFilterDiff] = useState('')
  const [filterType, setFilterType] = useState('')
  const [filterQ, setFilterQ] = useState('')
  const [filterAcc, setFilterAcc] = useState('') // '', 'high', 'mid', 'low', 'none'
  const [loading, setLoading] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [showAutoFill, setShowAutoFill] = useState(false)
  const [autoRules, setAutoRules] = useState([{ categoryId: '', difficulty: '', count: 5 }])
  const [showNewStage, setShowNewStage] = useState(false)
  const [newStageName, setNewStageName] = useState('')
  const [newStageType, setNewStageType] = useState<StageType>('WAJIB')

  const activeStage = stages.find((s) => s.id === activeStageId) ?? null

  // Soal yg sdh ada di semua stage (untuk exclude dari bank)
  const allQuizQuestionIds = new Set(stages.flatMap((s) => s.questions.map((sq) => sq.question.id)))

  // Tambah stage baru
  const addStage = async () => {
    if (!newStageName.trim()) return
    setLoading('new-stage')
    const res = await fetch(`/api/admin/quizzes/${quiz.id}/stages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newStageName, type: newStageType }),
    })
    const data = await res.json()
    setLoading(null)
    if (!res.ok) {
      alert(data.error)
      return
    }
    const stage: Stage = { ...data.data, questions: [] }
    setStages((prev) => [...prev, stage])
    setActiveStageId(stage.id)
    setNewStageName('')
    setShowNewStage(false)
  }

  // Hapus stage
  const deleteStage = async (stageId: string) => {
    if (!confirm('Hapus tahap ini? Semua soal dalam tahap juga akan dihapus.')) return
    const res = await fetch(`/api/admin/stages/${stageId}`, { method: 'DELETE' })
    if (!res.ok) return
    const remaining = stages.filter((s) => s.id !== stageId)
    setStages(remaining)
    if (activeStageId === stageId) setActiveStageId(remaining[0]?.id ?? null)
  }

  // Update pengaturan stage
  const updateStageSetting = async (stageId: string, field: string, value: unknown) => {
    await fetch(`/api/admin/stages/${stageId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [field]: value }),
    })
    setStages((prev) => prev.map((s) => (s.id === stageId ? { ...s, [field]: value } : s)))
  }

  // Tambah soal ke stage aktif
  const addQuestion = async (questionId: string) => {
    if (!activeStageId) {
      alert('Pilih atau buat tahap terlebih dahulu.')
      return
    }
    setLoading(questionId)
    const res = await fetch(`/api/admin/stages/${activeStageId}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questionId }),
    })
    const data = await res.json()
    setLoading(null)
    if (!res.ok) {
      alert(data.error)
      return
    }

    const sq: StageQuestion = data.data
    setStages((prev) =>
      prev.map((s) => (s.id === activeStageId ? { ...s, questions: [...s.questions, sq] } : s))
    )
    setBankQuestions((prev) => prev.filter((q) => q.id !== questionId))
    showMsg('Soal ditambahkan ke tahap')
  }

  // Hapus soal dari stage
  const removeQuestion = async (stageId: string, sqId: string, questionId: string) => {
    const res = await fetch(`/api/admin/stages/${stageId}/questions/${sqId}`, { method: 'DELETE' })
    if (!res.ok) return
    const removed = stages.find((s) => s.id === stageId)?.questions.find((sq) => sq.id === sqId)
    setStages((prev) =>
      prev.map((s) =>
        s.id === stageId ? { ...s, questions: s.questions.filter((sq) => sq.id !== sqId) } : s
      )
    )
    if (removed) setBankQuestions((prev) => [removed.question, ...prev])
    void questionId
  }

  // Auto-fill stage aktif
  const handleAutoFill = async () => {
    if (!activeStageId) return
    const rules = autoRules.map((r) => ({
      ...(r.categoryId ? { categoryId: r.categoryId } : {}),
      ...(r.difficulty ? { difficulty: r.difficulty } : {}),
      count: r.count,
    }))
    const res = await fetch(`/api/admin/stages/${activeStageId}/auto-fill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rules }),
    })
    const data = await res.json()
    if (res.ok) {
      showMsg(data.data.message)
      // Reload stages
      const updated = await fetch(`/api/admin/quizzes/${quiz.id}/stages`).then((r) => r.json())
      setStages(updated.data ?? [])
      setShowAutoFill(false)
    } else {
      alert(data.error)
    }
  }

  const showMsg = (msg: string) => {
    setMessage(msg)
    setTimeout(() => setMessage(''), 3000)
  }

  const filteredBank = useCallback(() => {
    return bankQuestions.filter((q) => {
      if (allQuizQuestionIds.has(q.id)) return false
      if (filterCat && q.category.id !== filterCat) return false
      if (filterDiff && q.difficulty !== filterDiff) return false
      if (filterType && q.type !== filterType) return false
      if (filterQ && !q.content.toLowerCase().includes(filterQ.toLowerCase())) return false
      if (filterAcc) {
        if (filterAcc === 'none' && q.timesAnswered > 0) return false
        if (filterAcc !== 'none') {
          if (q.timesAnswered === 0) return false
          const rate = (q.timesCorrect / q.timesAnswered) * 100
          if (filterAcc === 'high' && rate < 70) return false
          if (filterAcc === 'mid' && (rate < 40 || rate >= 70)) return false
          if (filterAcc === 'low' && rate >= 40) return false
        }
      }
      return true
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bankQuestions, filterCat, filterDiff, filterType, filterQ, filterAcc, stages])

  return (
    <div className="flex gap-5" style={{ height: 'calc(100vh - 180px)' }}>
      {/* ── Panel Kiri — Bank Soal ──────────────────────────────────────── */}
      <div className="w-5/12 flex flex-col bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="p-3 border-b border-gray-100">
          <p className="font-semibold text-gray-800 text-sm mb-2">
            Bank Soal ({filteredBank().length})
          </p>
          <div className="space-y-2">
            <input
              value={filterQ}
              onChange={(e) => setFilterQ(e.target.value)}
              placeholder="Cari soal..."
              className="w-full px-2 py-1.5 border border-gray-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
            <div className="flex gap-1.5 flex-wrap">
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
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="px-2 py-1.5 border border-gray-300 rounded-lg text-xs bg-white"
              >
                <option value="">Semua Tipe</option>
                <option value="MULTIPLE_CHOICE">PG</option>
                <option value="TRUE_FALSE">B/S</option>
                <option value="SHORT_ANSWER">Isian</option>
              </select>
              <select
                value={filterAcc}
                onChange={(e) => setFilterAcc(e.target.value)}
                className="px-2 py-1.5 border border-gray-300 rounded-lg text-xs bg-white"
              >
                <option value="">Semua Akurasi</option>
                <option value="high">&ge;70% benar</option>
                <option value="mid">40–69% benar</option>
                <option value="low">&lt;40% benar</option>
                <option value="none">Belum pernah dimainkan</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
          {filteredBank().map((q) => (
            <div key={q.id} className="px-3 py-2.5 hover:bg-gray-50 flex items-start gap-2">
              <div className="flex-1 min-w-0">
                <p className="text-xs text-gray-800 line-clamp-2 leading-relaxed">{q.content}</p>
                <div className="flex gap-1.5 mt-1 flex-wrap">
                  <span
                    className="text-xs px-1.5 py-0.5 rounded"
                    style={{ background: `${q.category.color}20`, color: q.category.color }}
                  >
                    {q.category.icon} {q.category.name}
                  </span>
                  <span className={`text-xs px-1.5 py-0.5 rounded ${diffColor[q.difficulty]}`}>
                    {diffLabel[q.difficulty]}
                  </span>
                  <span className="text-xs text-gray-400">
                    {typeLabel[q.type]} · {q.points}p
                  </span>
                  {q.timesAnswered > 0 &&
                    (() => {
                      const rate = Math.round((q.timesCorrect / q.timesAnswered) * 100)
                      const cls =
                        rate >= 70
                          ? 'text-green-600'
                          : rate >= 40
                            ? 'text-yellow-600'
                            : 'text-red-500'
                      return <span className={`text-xs font-medium ${cls}`}>{rate}% benar</span>
                    })()}
                </div>
              </div>
              <button
                onClick={() => addQuestion(q.id)}
                disabled={loading === q.id || !activeStageId}
                className="text-xs font-medium text-brand-600 hover:text-brand-800 border border-brand-300 px-2 py-1 rounded-lg hover:bg-brand-50 disabled:opacity-40 flex-shrink-0"
              >
                {loading === q.id ? '…' : '+ Tambah'}
              </button>
            </div>
          ))}
          {filteredBank().length === 0 && (
            <p className="text-center text-gray-400 text-xs py-10">Tidak ada soal yang cocok.</p>
          )}
        </div>

        <div className="p-2.5 border-t border-gray-100 flex gap-2">
          <button
            onClick={() => setShowAutoFill(true)}
            disabled={!activeStageId}
            className="flex-1 text-xs font-medium text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 px-2 py-1.5 rounded-lg disabled:opacity-40"
          >
            ⚡ Isi Otomatis ke Tahap Aktif
          </button>
        </div>
      </div>

      {/* ── Panel Kanan — Tahap ─────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col bg-white border border-gray-200 rounded-xl overflow-hidden">
        {/* Tab bar */}
        <div className="flex items-center gap-1 px-3 pt-2 border-b border-gray-100 overflow-x-auto">
          {stages.map((s) => (
            <button
              key={s.id}
              onClick={() => setActiveStageId(s.id)}
              className={`flex-shrink-0 px-3 py-1.5 rounded-t-lg text-xs font-medium border-b-2 transition-colors ${
                s.id === activeStageId
                  ? 'border-brand-600 text-brand-700 bg-brand-50'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <span
                className={`inline-block px-1 py-0.5 rounded text-xs mr-1.5 ${stageTypeColor[s.type]}`}
              >
                {stageTypeLabel[s.type]}
              </span>
              {s.name}
              <span className="ml-1.5 text-gray-400">({s.questions.length})</span>
            </button>
          ))}
          <button
            onClick={() => setShowNewStage(true)}
            className="flex-shrink-0 px-2.5 py-1.5 text-xs text-gray-400 hover:text-brand-600 hover:bg-brand-50 rounded-lg ml-1"
          >
            + Tahap
          </button>
          {message && (
            <span className="ml-auto text-xs text-green-600 bg-green-50 px-2 py-1 rounded flex-shrink-0">
              {message}
            </span>
          )}
        </div>

        {/* Konten stage aktif */}
        {!activeStage ? (
          <div className="flex-1 flex items-center justify-center text-gray-400 text-sm">
            <div className="text-center">
              <p className="text-4xl mb-3">📋</p>
              <p>Belum ada tahap.</p>
              <button
                onClick={() => setShowNewStage(true)}
                className="mt-3 text-brand-600 text-sm hover:underline"
              >
                + Buat tahap pertama
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto">
            {/* Pengaturan stage */}
            <div className="p-3 bg-gray-50 border-b border-gray-100">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded font-medium ${stageTypeColor[activeStage.type]}`}
                  >
                    {stageTypeLabel[activeStage.type]}
                  </span>
                  <span className="text-xs font-semibold text-gray-700">{activeStage.name}</span>
                  <span className="text-xs text-gray-400">{activeStage.questions.length} soal</span>
                </div>
                <button
                  onClick={() => deleteStage(activeStage.id)}
                  className="text-xs text-red-400 hover:text-red-600 hover:bg-red-50 px-2 py-1 rounded"
                >
                  Hapus Tahap
                </button>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                <label className="flex flex-col gap-0.5">
                  <span className="text-gray-500">Tipe Tahap</span>
                  <select
                    value={activeStage.type}
                    onChange={(e) => updateStageSetting(activeStage.id, 'type', e.target.value)}
                    className="px-2 py-1 border border-gray-300 rounded-lg bg-white text-xs"
                  >
                    <option value="WAJIB">Wajib</option>
                    <option value="REBUTAN">Rebutan</option>
                    <option value="LEMPARAN">Lemparan</option>
                    <option value="CHALLENGE">Challenge</option>
                  </select>
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-gray-500">Waktu/Soal (dtk)</span>
                  <input
                    type="number"
                    min={5}
                    max={300}
                    value={activeStage.timePerQuestion}
                    onBlur={(e) =>
                      updateStageSetting(activeStage.id, 'timePerQuestion', Number(e.target.value))
                    }
                    onChange={(e) =>
                      setStages((prev) =>
                        prev.map((s) =>
                          s.id === activeStage.id
                            ? { ...s, timePerQuestion: Number(e.target.value) }
                            : s
                        )
                      )
                    }
                    className="px-2 py-1 border border-gray-300 rounded-lg text-xs w-full"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-gray-500">Poin Benar</span>
                  <input
                    type="number"
                    value={activeStage.pointsCorrect}
                    onBlur={(e) =>
                      updateStageSetting(activeStage.id, 'pointsCorrect', Number(e.target.value))
                    }
                    onChange={(e) =>
                      setStages((prev) =>
                        prev.map((s) =>
                          s.id === activeStage.id
                            ? { ...s, pointsCorrect: Number(e.target.value) }
                            : s
                        )
                      )
                    }
                    className="px-2 py-1 border border-gray-300 rounded-lg text-xs w-full"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-gray-500">Penalti Salah</span>
                  <input
                    type="number"
                    value={activeStage.pointsWrong}
                    onBlur={(e) =>
                      updateStageSetting(activeStage.id, 'pointsWrong', Number(e.target.value))
                    }
                    onChange={(e) =>
                      setStages((prev) =>
                        prev.map((s) =>
                          s.id === activeStage.id
                            ? { ...s, pointsWrong: Number(e.target.value) }
                            : s
                        )
                      )
                    }
                    className="px-2 py-1 border border-gray-300 rounded-lg text-xs w-full"
                  />
                </label>
              </div>
            </div>

            {/* Daftar soal dalam stage */}
            <div className="divide-y divide-gray-50">
              {activeStage.questions.map((sq, idx) => (
                <div key={sq.id} className="px-3 py-2.5 flex items-start gap-2.5 hover:bg-gray-50">
                  <span className="w-5 h-5 rounded-full bg-gray-100 text-gray-500 text-xs flex items-center justify-center flex-shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-gray-800 line-clamp-2">{sq.question.content}</p>
                    <div className="flex gap-1.5 mt-1 flex-wrap">
                      <span
                        className="text-xs px-1.5 py-0.5 rounded"
                        style={{
                          background: `${sq.question.category.color}20`,
                          color: sq.question.category.color,
                        }}
                      >
                        {sq.question.category.icon} {sq.question.category.name}
                      </span>
                      <span
                        className={`text-xs px-1.5 py-0.5 rounded ${diffColor[sq.question.difficulty]}`}
                      >
                        {diffLabel[sq.question.difficulty]}
                      </span>
                      <span className="text-xs text-gray-400">{typeLabel[sq.question.type]}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => removeQuestion(activeStage.id, sq.id, sq.question.id)}
                    className="text-xs text-red-400 hover:text-red-600 px-2 py-1 rounded hover:bg-red-50 flex-shrink-0"
                  >
                    Hapus
                  </button>
                </div>
              ))}
              {activeStage.questions.length === 0 && (
                <p className="text-center text-gray-400 text-xs py-10">
                  Tahap ini belum memiliki soal. Klik &ldquo;+ Tambah&rdquo; dari bank soal di kiri.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Modal Tambah Stage ──────────────────────────────────────────── */}
      {showNewStage && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm mx-4 p-5">
            <h3 className="font-semibold text-gray-900 mb-4">Tambah Tahap Baru</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Nama Tahap</label>
                <input
                  value={newStageName}
                  onChange={(e) => setNewStageName(e.target.value)}
                  placeholder="Contoh: Tahap Wajib, Babak Rebutan..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Tipe Tahap</label>
                <select
                  value={newStageType}
                  onChange={(e) => setNewStageType(e.target.value as StageType)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                >
                  <option value="WAJIB">Wajib — semua peserta menjawab sendiri</option>
                  <option value="REBUTAN">Rebutan — siapa cepat dia dapat poin</option>
                  <option value="LEMPARAN">Lemparan — jika salah dilempar ke lawan</option>
                  <option value="CHALLENGE">Challenge — variasi rebutan berhadiah</option>
                </select>
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button
                onClick={() => setShowNewStage(false)}
                className="flex-1 py-2 border border-gray-300 rounded-lg text-sm text-gray-600"
              >
                Batal
              </button>
              <button
                onClick={addStage}
                disabled={loading === 'new-stage' || !newStageName.trim()}
                className="flex-1 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-sm font-semibold disabled:opacity-50"
              >
                {loading === 'new-stage' ? 'Menyimpan…' : 'Buat Tahap'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal Auto-fill ──────────────────────────────────────────────── */}
      {showAutoFill && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md mx-4 p-6">
            <h3 className="font-semibold text-gray-900 mb-1">Isi Otomatis Tahap</h3>
            <p className="text-xs text-gray-500 mb-4">
              Soal dipilih acak dari bank dan ditambahkan ke tahap:{' '}
              <strong>{activeStage?.name}</strong>
            </p>
            {autoRules.map((rule, idx) => (
              <div key={idx} className="flex gap-2 mb-3 items-center">
                <select
                  value={rule.categoryId}
                  onChange={(e) => {
                    const r = [...autoRules]
                    r[idx].categoryId = e.target.value
                    setAutoRules(r)
                  }}
                  className="flex-1 px-2 py-1.5 border border-gray-300 rounded-lg text-sm bg-white"
                >
                  <option value="">Semua Kategori</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={rule.difficulty}
                  onChange={(e) => {
                    const r = [...autoRules]
                    r[idx].difficulty = e.target.value
                    setAutoRules(r)
                  }}
                  className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm bg-white"
                >
                  <option value="">Semua</option>
                  <option value="EASY">Mudah</option>
                  <option value="MEDIUM">Sedang</option>
                  <option value="HARD">Sulit</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={rule.count}
                  onChange={(e) => {
                    const r = [...autoRules]
                    r[idx].count = Number(e.target.value)
                    setAutoRules(r)
                  }}
                  className="w-16 px-2 py-1.5 border border-gray-300 rounded-lg text-sm text-center"
                />
                {autoRules.length > 1 && (
                  <button
                    onClick={() => setAutoRules((r) => r.filter((_, i) => i !== idx))}
                    className="text-red-400 hover:text-red-600 text-lg leading-none"
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
            <button
              onClick={() =>
                setAutoRules((r) => [...r, { categoryId: '', difficulty: '', count: 5 }])
              }
              className="text-xs text-brand-600 hover:underline mb-4 block"
            >
              + Tambah kriteria
            </button>
            <div className="flex gap-3">
              <button
                onClick={() => setShowAutoFill(false)}
                className="flex-1 py-2 border border-gray-300 rounded-lg text-sm text-gray-600"
              >
                Batal
              </button>
              <button
                onClick={handleAutoFill}
                className="flex-1 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-sm font-semibold"
              >
                Isi Sekarang
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
