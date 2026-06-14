'use client'

import { useState } from 'react'

type Category = { id: string; name: string; icon: string }

type GeneratedQuestion = {
  content: string
  type: 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER'
  options?: string[]
  correctAnswer: string
  explanation: string
  difficulty: 'EASY' | 'MEDIUM' | 'HARD'
  points: number
}

type ReviewQuestion = GeneratedQuestion & {
  categoryId: string
  saved: boolean
  saving: boolean
  error?: string
}

const diffLabel: Record<string, string> = { EASY: 'Mudah', MEDIUM: 'Sedang', HARD: 'Sulit' }
const typeLabel: Record<string, string> = {
  MULTIPLE_CHOICE: 'Pilihan Ganda',
  TRUE_FALSE: 'Benar/Salah',
  SHORT_ANSWER: 'Isian Singkat',
}

export default function GenerateForm({ categories }: { categories: Category[] }) {
  const [topic, setTopic] = useState('')
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '')
  const [difficulty, setDifficulty] = useState<'EASY' | 'MEDIUM' | 'HARD'>('MEDIUM')
  const [type, setType] = useState<'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER'>(
    'MULTIPLE_CHOICE'
  )
  const [count, setCount] = useState(5)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [questions, setQuestions] = useState<ReviewQuestion[]>([])
  const [step, setStep] = useState<'form' | 'review'>('form')

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault()
    if (!topic.trim()) return
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/admin/questions/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: topic.trim(), categoryId, difficulty, type, count }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Terjadi kesalahan')
      const generated: GeneratedQuestion[] = json.data.questions
      setQuestions(
        generated.map((q) => ({
          ...q,
          categoryId: json.data.categoryId,
          saved: false,
          saving: false,
        }))
      )
      setStep('review')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal generate soal')
    } finally {
      setLoading(false)
    }
  }

  function updateQuestion(idx: number, patch: Partial<ReviewQuestion>) {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)))
  }

  async function saveQuestion(idx: number) {
    const q = questions[idx]
    if (q.saved || q.saving) return
    updateQuestion(idx, { saving: true, error: undefined })
    try {
      const body = {
        content: q.content,
        type: q.type,
        options: q.options,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation || undefined,
        difficulty: q.difficulty,
        points: q.points,
        categoryId: q.categoryId,
        tags: [],
      }
      const res = await fetch('/api/admin/questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Gagal menyimpan')
      updateQuestion(idx, { saved: true, saving: false })
    } catch (err) {
      updateQuestion(idx, {
        saving: false,
        error: err instanceof Error ? err.message : 'Gagal menyimpan',
      })
    }
  }

  async function saveAll() {
    const unsaved = questions
      .map((_, i) => i)
      .filter((i) => !questions[i].saved && !questions[i].saving)
    await Promise.all(unsaved.map((i) => saveQuestion(i)))
  }

  const savedCount = questions.filter((q) => q.saved).length

  if (step === 'review') {
    return (
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <p className="text-sm text-gray-500">
              {savedCount}/{questions.length} soal tersimpan
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => {
                setStep('form')
                setQuestions([])
              }}
              className="px-3 py-2 border border-gray-300 text-gray-600 text-sm rounded-lg hover:bg-gray-50"
            >
              ← Generate Baru
            </button>
            <button
              onClick={saveAll}
              disabled={savedCount === questions.length}
              className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              Simpan Semua ({questions.length - savedCount} tersisa)
            </button>
          </div>
        </div>

        <div className="space-y-4">
          {questions.map((q, idx) => (
            <div
              key={idx}
              className={`bg-white border rounded-xl p-4 ${q.saved ? 'border-green-300 bg-green-50' : 'border-gray-200'}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 space-y-3">
                  {/* Soal */}
                  <div>
                    <label className="text-xs font-semibold text-gray-500 mb-1 block">
                      Soal #{idx + 1}
                    </label>
                    <textarea
                      value={q.content}
                      onChange={(e) => updateQuestion(idx, { content: e.target.value })}
                      disabled={q.saved}
                      rows={2}
                      className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 resize-none focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:bg-gray-50 disabled:text-gray-500"
                    />
                  </div>

                  {/* Opsi untuk MC dan T/F */}
                  {(q.type === 'MULTIPLE_CHOICE' || q.type === 'TRUE_FALSE') && q.options && (
                    <div>
                      <label className="text-xs font-semibold text-gray-500 mb-1 block">
                        Pilihan Jawaban
                      </label>
                      <div className="space-y-1">
                        {q.options.map((opt, oi) => (
                          <div key={oi} className="flex items-center gap-2">
                            <span
                              className={`flex-shrink-0 w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${String(oi) === q.correctAnswer ? 'bg-green-500 text-white' : 'bg-gray-100 text-gray-500'}`}
                            >
                              {q.type === 'MULTIPLE_CHOICE'
                                ? ['A', 'B', 'C', 'D'][oi]
                                : oi === 0
                                  ? 'B'
                                  : 'S'}
                            </span>
                            {q.type === 'MULTIPLE_CHOICE' ? (
                              <input
                                type="text"
                                value={opt}
                                disabled={q.saved}
                                onChange={(e) => {
                                  const newOpts = [...(q.options ?? [])]
                                  newOpts[oi] = e.target.value
                                  updateQuestion(idx, { options: newOpts })
                                }}
                                className="flex-1 text-sm border border-gray-200 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-brand-500 disabled:bg-gray-50 disabled:text-gray-500"
                              />
                            ) : (
                              <span className="text-sm text-gray-700">{opt}</span>
                            )}
                            <button
                              disabled={q.saved}
                              onClick={() => updateQuestion(idx, { correctAnswer: String(oi) })}
                              className={`text-xs px-2 py-0.5 rounded ${String(oi) === q.correctAnswer ? 'bg-green-100 text-green-700 font-medium' : 'text-gray-400 hover:text-green-600'}`}
                            >
                              {String(oi) === q.correctAnswer ? '✓ Benar' : 'Pilih'}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Jawaban isian */}
                  {q.type === 'SHORT_ANSWER' && (
                    <div>
                      <label className="text-xs font-semibold text-gray-500 mb-1 block">
                        Jawaban
                      </label>
                      <input
                        type="text"
                        value={q.correctAnswer}
                        disabled={q.saved}
                        onChange={(e) => updateQuestion(idx, { correctAnswer: e.target.value })}
                        className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:bg-gray-50 disabled:text-gray-500"
                      />
                    </div>
                  )}

                  {/* Penjelasan */}
                  <div>
                    <label className="text-xs font-semibold text-gray-500 mb-1 block">
                      Penjelasan (opsional)
                    </label>
                    <input
                      type="text"
                      value={q.explanation}
                      disabled={q.saved}
                      onChange={(e) => updateQuestion(idx, { explanation: e.target.value })}
                      className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:bg-gray-50 disabled:text-gray-500"
                    />
                  </div>

                  {/* Meta */}
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-gray-500">{typeLabel[q.type]}</span>
                    <span className="text-xs text-gray-400">·</span>
                    <span className="text-xs text-gray-500">{diffLabel[q.difficulty]}</span>
                    <span className="text-xs text-gray-400">·</span>
                    <span className="text-xs text-gray-500">{q.points} poin</span>
                  </div>

                  {q.error && <p className="text-xs text-red-600">{q.error}</p>}
                </div>

                {/* Tombol simpan per soal */}
                <div className="flex-shrink-0">
                  {q.saved ? (
                    <span className="text-green-600 text-sm font-medium">✓ Tersimpan</span>
                  ) : (
                    <button
                      onClick={() => saveQuestion(idx)}
                      disabled={q.saving}
                      className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors"
                    >
                      {q.saving ? 'Menyimpan...' : 'Simpan'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {savedCount === questions.length && questions.length > 0 && (
          <div className="mt-4 p-4 bg-green-50 border border-green-200 rounded-xl text-center">
            <p className="text-green-700 font-medium">Semua soal berhasil disimpan ke bank soal!</p>
            <button
              onClick={() => {
                setStep('form')
                setQuestions([])
              }}
              className="mt-2 text-sm text-brand-600 hover:underline"
            >
              Generate soal baru
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <form
      onSubmit={handleGenerate}
      className="bg-white border border-gray-200 rounded-xl p-6 space-y-5"
    >
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Topik / Deskripsi</label>
        <input
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Contoh: Fotosintesis pada tumbuhan, Proklamasi Kemerdekaan 1945..."
          required
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
        />
        <p className="text-xs text-gray-400 mt-1">
          Deskripsikan topik soal secara spesifik untuk hasil terbaik.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Kategori</label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            required
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Tipe Soal</label>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as typeof type)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            <option value="MULTIPLE_CHOICE">Pilihan Ganda</option>
            <option value="TRUE_FALSE">Benar / Salah</option>
            <option value="SHORT_ANSWER">Isian Singkat</option>
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Tingkat Kesulitan</label>
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            <option value="EASY">Mudah</option>
            <option value="MEDIUM">Sedang</option>
            <option value="HARD">Sulit</option>
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Jumlah Soal</label>
          <input
            type="number"
            min={1}
            max={10}
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
          <p className="text-xs text-gray-400 mt-1">Maksimal 10 soal per generate.</p>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="flex justify-end gap-3 pt-1">
        <a
          href="/admin/questions"
          className="px-4 py-2 border border-gray-300 text-gray-600 text-sm rounded-lg hover:bg-gray-50"
        >
          Batal
        </a>
        <button
          type="submit"
          disabled={loading || !topic.trim() || !categoryId}
          className="px-5 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors flex items-center gap-2"
        >
          {loading ? (
            <>
              <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                />
              </svg>
              Sedang generate...
            </>
          ) : (
            '✨ Generate Soal'
          )}
        </button>
      </div>
    </form>
  )
}
