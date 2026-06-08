'use client'

import { useState, useCallback } from 'react'

type Category = { id: string; name: string; icon: string; color: string }
type Question = {
  id: string; content: string; type: string; difficulty: string; points: number
  options: string[] | null; correctAnswer: string; imageUrl: string | null
  category: Category
}
type QuizQuestion = { id: string; order: number; pointOverride: number | null; question: Question }
type Quiz = { id: string; name: string; shuffleQuestions: boolean; shuffleOptions: boolean }

const diffColor: Record<string, string> = { EASY: 'bg-green-100 text-green-700', MEDIUM: 'bg-yellow-100 text-yellow-700', HARD: 'bg-red-100 text-red-700' }
const diffLabel: Record<string, string> = { EASY: 'Mudah', MEDIUM: 'Sedang', HARD: 'Sulit' }
const typeLabel: Record<string, string> = { MULTIPLE_CHOICE: 'PG', TRUE_FALSE: 'B/S' }

type Props = {
  quiz: Quiz
  initialBankQuestions: Question[]
  categories: Category[]
}

export default function QuizEditor({ quiz, initialBankQuestions, categories }: Props) {
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([])
  const [bankQuestions, setBankQuestions] = useState(initialBankQuestions)
  const [filterCat, setFilterCat] = useState('')
  const [filterDiff, setFilterDiff] = useState('')
  const [filterQ, setFilterQ] = useState('')
  const [loading, setLoading] = useState<string | null>(null)
  const [autoRules, setAutoRules] = useState([{ categoryId: '', difficulty: '', count: 5 }])
  const [showAutoFill, setShowAutoFill] = useState(false)
  const [message, setMessage] = useState('')

  // Muat soal yang ada dalam paket
  useState(() => {
    fetch(`/api/admin/quizzes/${quiz.id}`)
      .then((r) => r.json())
      .then((d) => setQuizQuestions(d.data?.questions ?? []))
  })

  const totalPoints = quizQuestions.reduce((sum, qq) => sum + (qq.pointOverride ?? qq.question.points), 0)

  const addQuestion = async (questionId: string) => {
    setLoading(questionId)
    const res = await fetch(`/api/admin/quizzes/${quiz.id}/questions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questionId }),
    })
    const data = await res.json()
    setLoading(null)
    if (!res.ok) { alert(data.error); return }

    setQuizQuestions((prev) => [...prev, data.data])
    setBankQuestions((prev) => prev.filter((q) => q.id !== questionId))
  }

  const removeQuestion = async (qqId: string, questionId: string) => {
    const res = await fetch(`/api/admin/quizzes/${quiz.id}/questions/${qqId}`, { method: 'DELETE' })
    if (!res.ok) return
    const removed = quizQuestions.find((qq) => qq.id === qqId)
    setQuizQuestions((prev) => prev.filter((qq) => qq.id !== qqId))
    if (removed) setBankQuestions((prev) => [removed.question, ...prev])
    void questionId
  }

  const handleAutoFill = async () => {
    const rules = autoRules.map((r) => ({
      ...(r.categoryId ? { categoryId: r.categoryId } : {}),
      ...(r.difficulty ? { difficulty: r.difficulty } : {}),
      count: r.count,
    }))
    const res = await fetch(`/api/admin/quizzes/${quiz.id}/auto-fill`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rules }),
    })
    const data = await res.json()
    if (res.ok) {
      setMessage(data.data.message)
      // Reload quiz questions
      const updated = await fetch(`/api/admin/quizzes/${quiz.id}`).then((r) => r.json())
      setQuizQuestions(updated.data?.questions ?? [])
      setShowAutoFill(false)
    } else {
      alert(data.error)
    }
  }

  const filteredBank = useCallback(() => {
    return bankQuestions.filter((q) => {
      if (filterCat && q.category.id !== filterCat) return false
      if (filterDiff && q.difficulty !== filterDiff) return false
      if (filterQ && !q.content.toLowerCase().includes(filterQ.toLowerCase())) return false
      return true
    })
  }, [bankQuestions, filterCat, filterDiff, filterQ])

  return (
    <div className="flex gap-5 h-[calc(100vh-200px)]">
      {/* Panel Kiri — Bank Soal */}
      <div className="w-1/2 flex flex-col bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-gray-100">
          <p className="font-semibold text-gray-800 mb-3">Bank Soal ({filteredBank().length})</p>
          <div className="flex gap-2 flex-wrap">
            <input value={filterQ} onChange={(e) => setFilterQ(e.target.value)}
              placeholder="Cari soal..." className="flex-1 min-w-0 px-2 py-1.5 border border-gray-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-brand-500" />
            <select value={filterCat} onChange={(e) => setFilterCat(e.target.value)} className="px-2 py-1.5 border border-gray-300 rounded-lg text-xs bg-white">
              <option value="">Semua Kategori</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
            </select>
            <select value={filterDiff} onChange={(e) => setFilterDiff(e.target.value)} className="px-2 py-1.5 border border-gray-300 rounded-lg text-xs bg-white">
              <option value="">Semua</option>
              <option value="EASY">Mudah</option>
              <option value="MEDIUM">Sedang</option>
              <option value="HARD">Sulit</option>
            </select>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
          {filteredBank().map((q) => (
            <div key={q.id} className="px-4 py-3 hover:bg-gray-50 flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm text-gray-800 line-clamp-2">{q.content}</p>
                <div className="flex gap-2 mt-1 flex-wrap">
                  <span className="text-xs px-1.5 py-0.5 rounded" style={{ background: `${q.category.color}20`, color: q.category.color }}>{q.category.icon} {q.category.name}</span>
                  <span className={`text-xs px-1.5 py-0.5 rounded ${diffColor[q.difficulty]}`}>{diffLabel[q.difficulty]}</span>
                  <span className="text-xs text-gray-400">{typeLabel[q.type]} · {q.points} poin</span>
                </div>
              </div>
              <button onClick={() => addQuestion(q.id)} disabled={loading === q.id}
                className="text-xs font-medium text-brand-600 hover:text-brand-800 border border-brand-300 px-2 py-1 rounded-lg hover:bg-brand-50 disabled:opacity-50 flex-shrink-0">
                {loading === q.id ? '...' : '+ Tambah'}
              </button>
            </div>
          ))}
          {filteredBank().length === 0 && (
            <p className="text-center text-gray-400 text-sm py-10">Tidak ada soal yang cocok.</p>
          )}
        </div>
        <div className="p-3 border-t border-gray-100">
          <button onClick={() => setShowAutoFill(!showAutoFill)} className="w-full text-xs font-medium text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 px-3 py-2 rounded-lg transition-colors">
            ⚡ Isi Otomatis Berdasarkan Kriteria
          </button>
        </div>
      </div>

      {/* Panel Kanan — Soal dalam Paket */}
      <div className="w-1/2 flex flex-col bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <p className="font-semibold text-gray-800">Soal dalam Paket ({quizQuestions.length})</p>
            <p className="text-xs text-gray-400 mt-0.5">Total {totalPoints} poin</p>
          </div>
          {message && <span className="text-xs text-green-600 bg-green-50 px-2 py-1 rounded">{message}</span>}
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
          {quizQuestions.map((qq, idx) => (
            <div key={qq.id} className="px-4 py-3 flex items-start gap-3 hover:bg-gray-50">
              <span className="w-6 h-6 rounded-full bg-gray-100 text-gray-500 text-xs font-medium flex items-center justify-center flex-shrink-0 mt-0.5">{idx + 1}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-gray-800 line-clamp-2">{qq.question.content}</p>
                <div className="flex gap-2 mt-1 flex-wrap">
                  <span className="text-xs px-1.5 py-0.5 rounded" style={{ background: `${qq.question.category.color}20`, color: qq.question.category.color }}>{qq.question.category.icon} {qq.question.category.name}</span>
                  <span className={`text-xs px-1.5 py-0.5 rounded ${diffColor[qq.question.difficulty]}`}>{diffLabel[qq.question.difficulty]}</span>
                  <span className="text-xs text-gray-400">{qq.pointOverride ?? qq.question.points} poin</span>
                </div>
              </div>
              <button onClick={() => removeQuestion(qq.id, qq.question.id)} className="text-xs text-red-500 hover:text-red-700 px-2 py-1 rounded hover:bg-red-50 flex-shrink-0">Hapus</button>
            </div>
          ))}
          {quizQuestions.length === 0 && (
            <p className="text-center text-gray-400 text-sm py-10">Belum ada soal. Tambahkan dari bank soal di kiri.</p>
          )}
        </div>
      </div>

      {/* Modal Auto-fill */}
      {showAutoFill && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md mx-4 p-6">
            <h3 className="font-semibold text-gray-900 mb-4">Isi Otomatis</h3>
            <p className="text-sm text-gray-500 mb-4">Tentukan kriteria, sistem akan memilih soal secara acak dari bank soal.</p>
            {autoRules.map((rule, idx) => (
              <div key={idx} className="flex gap-2 mb-3 items-center">
                <select value={rule.categoryId} onChange={(e) => { const r = [...autoRules]; r[idx].categoryId = e.target.value; setAutoRules(r) }}
                  className="flex-1 px-2 py-1.5 border border-gray-300 rounded-lg text-sm bg-white">
                  <option value="">Semua Kategori</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <select value={rule.difficulty} onChange={(e) => { const r = [...autoRules]; r[idx].difficulty = e.target.value; setAutoRules(r) }}
                  className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm bg-white">
                  <option value="">Semua</option>
                  <option value="EASY">Mudah</option>
                  <option value="MEDIUM">Sedang</option>
                  <option value="HARD">Sulit</option>
                </select>
                <input type="number" min={1} max={50} value={rule.count}
                  onChange={(e) => { const r = [...autoRules]; r[idx].count = Number(e.target.value); setAutoRules(r) }}
                  className="w-16 px-2 py-1.5 border border-gray-300 rounded-lg text-sm text-center" />
                {autoRules.length > 1 && <button onClick={() => setAutoRules((r) => r.filter((_, i) => i !== idx))} className="text-red-400 hover:text-red-600 text-lg leading-none">×</button>}
              </div>
            ))}
            <button onClick={() => setAutoRules((r) => [...r, { categoryId: '', difficulty: '', count: 5 }])}
              className="text-xs text-brand-600 hover:underline mb-4 block">+ Tambah kriteria</button>
            <div className="flex gap-3">
              <button onClick={() => setShowAutoFill(false)} className="flex-1 py-2 border border-gray-300 rounded-lg text-sm text-gray-600">Batal</button>
              <button onClick={handleAutoFill} className="flex-1 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-sm font-semibold">Isi Sekarang</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
