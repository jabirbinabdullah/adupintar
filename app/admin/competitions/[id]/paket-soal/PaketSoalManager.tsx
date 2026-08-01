'use client'

import { useState } from 'react'
import useSWR, { mutate as globalMutate } from 'swr'
import { fetcher } from '@/lib/fetcher'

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
}
type StageQuestion = { id: string; order: number; question: Question }
type Stage = {
  id: string
  name: string
  type: string
  order: number
  timePerQuestion: number
  pointsCorrect: number
  pointsWrong: number
  pointsPass: number
  questions: StageQuestion[]
}

type Rule = { categoryId: string; difficulty: string; count: number }

type Props = {
  competitionId: string
  competitionName: string
  quizId: string | null
  initialStages: Stage[]
  categories: Category[]
}

const diffColor: Record<string, string> = {
  EASY: 'bg-green-100 text-green-700',
  MEDIUM: 'bg-yellow-100 text-yellow-700',
  HARD: 'bg-red-100 text-red-700',
}
const diffLabel: Record<string, string> = { EASY: 'Mudah', MEDIUM: 'Sedang', HARD: 'Sulit' }
const diffTime: Record<string, number> = { EASY: 10, MEDIUM: 15, HARD: 25 }
const stageTypeColor: Record<string, string> = {
  WAJIB: 'bg-blue-100 text-blue-700',
  REBUTAN: 'bg-orange-100 text-orange-700',
  LEMPARAN: 'bg-purple-100 text-purple-700',
  CHALLENGE: 'bg-red-100 text-red-700',
}
const stageTypeLabel: Record<string, string> = {
  WAJIB: 'Wajib',
  REBUTAN: 'Rebutan',
  LEMPARAN: 'Lemparan',
  CHALLENGE: 'Challenge',
}

export default function PaketSoalManager({
  competitionId,
  competitionName,
  quizId: initialQuizId,
  initialStages,
  categories,
}: Props) {
  const [quizId, setQuizId] = useState<string | null>(initialQuizId)

  const stagesKey = quizId ? `/api/admin/quizzes/${quizId}/stages` : null
  // fallbackData cuma valid untuk quizId awal (dari server); begitu ensureQuiz() bikin
  // quiz baru, key berubah dan SWR fetch fresh — lalu createPaket sinkron pakai globalMutate.
  const { data: stagesData, mutate: mutateStages } = useSWR<{ data?: Stage[] }>(
    stagesKey,
    fetcher,
    {
      fallbackData: quizId === initialQuizId ? { data: initialStages } : undefined,
      revalidateOnMount: false,
    }
  )
  const stages = stagesData?.data ?? []

  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [showWizard, setShowWizard] = useState(false)

  // Wizard state
  const [wizardName, setWizardName] = useState('')
  const [wizardType, setWizardType] = useState('WAJIB')
  const [wizardRules, setWizardRules] = useState<Rule[]>([
    { categoryId: '', difficulty: '', count: 5 },
  ])
  const [wizardLoading, setWizardLoading] = useState(false)

  const showMsg = (msg: string) => {
    setMessage(msg)
    setTimeout(() => setMessage(''), 3500)
  }

  const ensureQuiz = async (): Promise<string | null> => {
    if (quizId) return quizId
    const res = await fetch(`/api/admin/competitions/${competitionId}/init-quiz`, {
      method: 'POST',
    })
    const data = await res.json()
    if (!res.ok) {
      alert(data.error)
      return null
    }
    setQuizId(data.data.id)
    return data.data.id
  }

  const createPaket = async () => {
    if (!wizardName.trim()) {
      alert('Masukkan nama paket soal.')
      return
    }
    const totalCount = wizardRules.reduce((s, r) => s + r.count, 0)
    if (totalCount < 5 || totalCount > 10) {
      alert(`Total soal harus antara 5–10 (saat ini: ${totalCount}).`)
      return
    }

    setWizardLoading(true)
    try {
      const qId = await ensureQuiz()
      if (!qId) return

      // 1. Buat stage baru
      const stageRes = await fetch(`/api/admin/quizzes/${qId}/stages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: wizardName, type: wizardType }),
      })
      const stageData = await stageRes.json()
      if (!stageRes.ok) {
        alert(stageData.error)
        return
      }
      const newStage: Stage = { ...stageData.data, questions: [] }

      // 2. Auto-fill soal ke stage
      const rules = wizardRules
        .filter((r) => r.count > 0)
        .map((r) => ({
          ...(r.categoryId ? { categoryId: r.categoryId } : {}),
          ...(r.difficulty ? { difficulty: r.difficulty } : {}),
          count: r.count,
        }))

      const fillRes = await fetch(`/api/admin/stages/${newStage.id}/auto-fill`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rules }),
      })
      const fillData = await fillRes.json()
      if (!fillRes.ok) {
        alert(fillData.error)
        return
      }

      // 3. Sinkronkan cache SWR dengan stage yang sudah terisi.
      // Pakai globalMutate + key eksplisit dari qId (bukan mutateStages closure),
      // karena setQuizId belum tentu sudah re-render saat baris ini jalan.
      await globalMutate(`/api/admin/quizzes/${qId}/stages`)

      showMsg(`Paket "${wizardName}" dibuat dengan ${fillData.data.added} soal`)
      setShowWizard(false)
      setWizardName('')
      setWizardRules([{ categoryId: '', difficulty: '', count: 5 }])
    } finally {
      setWizardLoading(false)
    }
  }

  const deleteStage = async (stageId: string, stageName: string) => {
    if (!confirm(`Hapus paket "${stageName}"? Semua soal dalam paket juga akan dihapus.`)) return
    const res = await fetch(`/api/admin/stages/${stageId}`, { method: 'DELETE' })
    if (res.ok) {
      mutateStages(
        (prev) => (prev?.data ? { data: prev.data.filter((s) => s.id !== stageId) } : prev),
        { revalidate: false }
      )
      if (expandedId === stageId) setExpandedId(null)
      showMsg('Paket soal dihapus')
    }
  }

  const removeQuestion = async (stageId: string, sqId: string) => {
    const res = await fetch(`/api/admin/stages/${stageId}/questions/${sqId}`, { method: 'DELETE' })
    if (!res.ok) return
    mutateStages(
      (prev) =>
        prev?.data
          ? {
              data: prev.data.map((s) =>
                s.id === stageId
                  ? { ...s, questions: s.questions.filter((sq) => sq.id !== sqId) }
                  : s
              ),
            }
          : prev,
      { revalidate: false }
    )
  }

  const totalSoalCount = (s: Stage) => {
    const byCat: Record<string, number> = {}
    const byDiff: Record<string, number> = {}
    for (const sq of s.questions) {
      const cat = sq.question.category.name
      const diff = sq.question.difficulty
      byCat[cat] = (byCat[cat] ?? 0) + 1
      byDiff[diff] = (byDiff[diff] ?? 0) + 1
    }
    return { byCat, byDiff }
  }

  const wizardTotal = wizardRules.reduce((s, r) => s + r.count, 0)
  const wizardValid = wizardTotal >= 5 && wizardTotal <= 10

  return (
    <div className="space-y-5">
      {/* Header bar */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-gray-600">
            Kompetisi: <span className="font-medium text-gray-800">{competitionName}</span>
          </p>
          <p className="text-xs text-gray-400 mt-0.5">
            {stages.length} paket soal · {stages.reduce((s, p) => s + p.questions.length, 0)} soal
            total
          </p>
        </div>
        <div className="flex items-center gap-3">
          {message && (
            <span className="text-xs text-green-700 bg-green-50 border border-green-200 px-3 py-1.5 rounded-lg">
              {message}
            </span>
          )}
          <button
            onClick={() => setShowWizard(true)}
            className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-lg transition-colors"
          >
            + Buat Paket Soal
          </button>
        </div>
      </div>

      {/* Info timer */}
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-blue-800">
        <p className="font-semibold mb-1">Durasi waktu per soal (berdasarkan tingkat kesulitan)</p>
        <div className="flex gap-4 mt-1 text-xs">
          <span className="bg-green-100 text-green-700 px-2 py-1 rounded font-medium">
            Mudah — 10 detik
          </span>
          <span className="bg-yellow-100 text-yellow-700 px-2 py-1 rounded font-medium">
            Sedang — 15 detik
          </span>
          <span className="bg-red-100 text-red-700 px-2 py-1 rounded font-medium">
            Sulit — 25 detik
          </span>
        </div>
        <p className="mt-2 text-xs text-blue-600">
          Timer hanya ditampilkan pada 10 detik terakhir setiap soal.
        </p>
      </div>

      {/* Daftar paket soal */}
      {stages.length === 0 ? (
        <div className="bg-white border border-gray-200 border-dashed rounded-xl p-12 text-center text-gray-400">
          <p className="text-4xl mb-3">📦</p>
          <p className="font-medium text-gray-600">Belum ada paket soal</p>
          <p className="text-sm mt-1">
            Klik &quot;+ Buat Paket Soal&quot; untuk menambah paket pertama
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {stages.map((stage, idx) => {
            const { byCat, byDiff } = totalSoalCount(stage)
            const isExpanded = expandedId === stage.id
            const isOk = stage.questions.length >= 5 && stage.questions.length <= 10
            return (
              <div
                key={stage.id}
                className="bg-white border border-gray-200 rounded-xl overflow-hidden"
              >
                <div className="flex items-center gap-3 px-4 py-3">
                  <span className="w-6 h-6 rounded-full bg-brand-100 text-brand-700 text-xs flex items-center justify-center font-bold flex-shrink-0">
                    {idx + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-gray-800 text-sm">{stage.name}</span>
                      <span
                        className={`text-xs px-1.5 py-0.5 rounded font-medium ${stageTypeColor[stage.type] ?? 'bg-gray-100 text-gray-600'}`}
                      >
                        {stageTypeLabel[stage.type] ?? stage.type}
                      </span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full font-medium ${isOk ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}
                      >
                        {stage.questions.length} soal {isOk ? '✓' : '(perlu 5–10)'}
                      </span>
                    </div>
                    <div className="flex gap-2 mt-1 flex-wrap">
                      {Object.entries(byDiff).map(([d, n]) => (
                        <span key={d} className={`text-xs px-1.5 py-0.5 rounded ${diffColor[d]}`}>
                          {diffLabel[d]}: {n} · {diffTime[d]}s
                        </span>
                      ))}
                      {Object.entries(byCat).map(([c, n]) => (
                        <span
                          key={c}
                          className="text-xs px-1.5 py-0.5 rounded bg-gray-100 text-gray-600"
                        >
                          {c}: {n}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : stage.id)}
                      className="text-xs font-medium text-brand-600 hover:underline"
                    >
                      {isExpanded ? 'Tutup' : 'Detail'}
                    </button>
                    <button
                      onClick={() => deleteStage(stage.id, stage.name)}
                      className="text-xs font-medium text-red-400 hover:text-red-600"
                    >
                      Hapus
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-gray-100 divide-y divide-gray-50">
                    {stage.questions.map((sq, qIdx) => (
                      <div
                        key={sq.id}
                        className="flex items-start gap-2.5 px-4 py-2.5 hover:bg-gray-50"
                      >
                        <span className="w-5 h-5 rounded-full bg-gray-100 text-gray-500 text-xs flex items-center justify-center flex-shrink-0 mt-0.5">
                          {qIdx + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs text-gray-800 line-clamp-2">
                            {sq.question.content}
                          </p>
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
                              {diffLabel[sq.question.difficulty]} ·{' '}
                              {diffTime[sq.question.difficulty]}s
                            </span>
                          </div>
                        </div>
                        <button
                          onClick={() => removeQuestion(stage.id, sq.id)}
                          className="text-xs text-red-400 hover:text-red-600 px-1.5 py-1 rounded hover:bg-red-50 flex-shrink-0"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                    {stage.questions.length === 0 && (
                      <p className="px-4 py-4 text-xs text-gray-400 text-center">Paket kosong.</p>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Wizard Buat Paket Soal */}
      {showWizard && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
            <div className="px-6 pt-6 pb-4 border-b border-gray-100">
              <h2 className="text-lg font-bold text-gray-900">Buat Paket Soal Baru</h2>
              <p className="text-sm text-gray-500 mt-0.5">
                Soal dipilih secara acak dari bank sesuai kriteria. Total soal:{' '}
                <strong>5–10</strong>.
              </p>
            </div>
            <div className="px-6 py-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Nama Paket Soal
                  </label>
                  <input
                    value={wizardName}
                    onChange={(e) => setWizardName(e.target.value)}
                    placeholder="Contoh: Tahap Wajib 1"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Tipe Tahap</label>
                  <select
                    value={wizardType}
                    onChange={(e) => setWizardType(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                  >
                    <option value="WAJIB">Wajib</option>
                    <option value="REBUTAN">Rebutan</option>
                    <option value="LEMPARAN">Lemparan</option>
                    <option value="CHALLENGE">Challenge</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-medium text-gray-700">
                    Kriteria Pemilihan Soal
                  </label>
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded-full ${wizardValid ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}
                  >
                    Total: {wizardTotal} soal {wizardValid ? '✓' : '(harus 5–10)'}
                  </span>
                </div>

                <div className="space-y-2">
                  {wizardRules.map((rule, idx) => (
                    <div key={idx} className="flex gap-2 items-center">
                      <select
                        value={rule.categoryId}
                        onChange={(e) =>
                          setWizardRules((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, categoryId: e.target.value } : r
                            )
                          )
                        }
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
                        value={rule.difficulty}
                        onChange={(e) =>
                          setWizardRules((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, difficulty: e.target.value } : r
                            )
                          )
                        }
                        className="px-2 py-1.5 border border-gray-300 rounded-lg text-xs bg-white"
                      >
                        <option value="">Semua Tingkat</option>
                        <option value="EASY">Mudah (10s)</option>
                        <option value="MEDIUM">Sedang (15s)</option>
                        <option value="HARD">Sulit (25s)</option>
                      </select>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() =>
                            setWizardRules((prev) =>
                              prev.map((r, i) =>
                                i === idx && r.count > 1 ? { ...r, count: r.count - 1 } : r
                              )
                            )
                          }
                          className="w-6 h-6 rounded bg-gray-100 hover:bg-gray-200 text-gray-600 text-sm font-bold flex items-center justify-center"
                        >
                          −
                        </button>
                        <span className="w-5 text-center text-sm font-semibold text-gray-700">
                          {rule.count}
                        </span>
                        <button
                          onClick={() =>
                            setWizardRules((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, count: r.count + 1 } : r))
                            )
                          }
                          className="w-6 h-6 rounded bg-gray-100 hover:bg-gray-200 text-gray-600 text-sm font-bold flex items-center justify-center"
                        >
                          +
                        </button>
                      </div>
                      {wizardRules.length > 1 && (
                        <button
                          onClick={() => setWizardRules((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-400 hover:text-red-600 text-base leading-none"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {wizardTotal < 10 && (
                  <button
                    onClick={() =>
                      setWizardRules((prev) => [
                        ...prev,
                        { categoryId: '', difficulty: '', count: 1 },
                      ])
                    }
                    className="mt-2 text-xs text-brand-600 hover:underline"
                  >
                    + Tambah kriteria
                  </button>
                )}
              </div>

              <div className="bg-gray-50 rounded-lg p-3 text-xs text-gray-500">
                <p className="font-medium text-gray-700 mb-1">Estimasi waktu paket ini:</p>
                {wizardRules.map(
                  (r, i) =>
                    r.count > 0 && (
                      <p key={i}>
                        · {r.count} soal{r.difficulty ? ` (${diffLabel[r.difficulty]})` : ''} ×{' '}
                        {r.difficulty ? `${diffTime[r.difficulty]}s` : '10–25s'}
                        {r.difficulty ? ` = ${r.count * diffTime[r.difficulty]}s` : ''}
                        {r.categoryId
                          ? ` dari ${categories.find((c) => c.id === r.categoryId)?.name ?? ''}`
                          : ''}
                      </p>
                    )
                )}
              </div>
            </div>

            <div className="px-6 pb-6 flex gap-3">
              <button
                onClick={() => {
                  setShowWizard(false)
                  setWizardName('')
                  setWizardRules([{ categoryId: '', difficulty: '', count: 5 }])
                }}
                className="flex-1 py-2.5 border border-gray-300 rounded-xl text-sm text-gray-600 hover:bg-gray-50"
              >
                Batal
              </button>
              <button
                onClick={createPaket}
                disabled={wizardLoading || !wizardName.trim() || !wizardValid}
                className="flex-1 py-2.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white rounded-xl text-sm font-semibold transition-colors"
              >
                {wizardLoading ? 'Membuat…' : 'Buat Paket Soal'}
              </button>
            </div>
          </div>
        </div>
      )}

      {loading && (
        <div className="fixed bottom-4 right-4 bg-gray-800 text-white text-sm px-4 py-2 rounded-lg shadow-lg">
          Menyimpan…
        </div>
      )}
    </div>
  )
}
