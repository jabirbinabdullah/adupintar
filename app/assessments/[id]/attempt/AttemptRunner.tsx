'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useAntiCheatCapture } from '@/hooks/useAntiCheatCapture'

type QuestionForClient = {
  id: string
  content: string
  imageUrl: string | null
  type: string
  options: string[] | null
}
// Jeda setelah ketikan terakhir sebelum jawaban isian disimpan otomatis ke server.
const DRAFT_SAVE_DELAY_MS = 700

type AnswerRow = { questionId: string; answer: string | null }
type AttemptState = {
  id: string
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'AUTO_SUBMITTED'
  expiresAt: string
  score: number | null
  maxScore: number
  needsManualGrading: boolean
}

export default function AttemptRunner({
  attemptId,
  assessmentId,
}: {
  attemptId: string
  assessmentId: string
}) {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState<AttemptState | null>(null)
  const [title, setTitle] = useState('')
  const [blockCopyPaste, setBlockCopyPaste] = useState(false)
  const [detectTabSwitch, setDetectTabSwitch] = useState(false)
  const [questions, setQuestions] = useState<QuestionForClient[]>([])
  const [answers, setAnswers] = useState<Record<string, string | null>>({})
  const [currentIndex, setCurrentIndex] = useState(0)
  const [msLeft, setMsLeft] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [savingQuestionId, setSavingQuestionId] = useState<string | null>(null)
  // Draf jawaban isian yang belum terkirim + timer debounce-nya, per soal.
  const pendingDrafts = useRef(new Map<string, string>())
  const draftTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  // ── Muat attempt ────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false
    fetch(`/api/assessments/attempts/${attemptId}`)
      .then((r) => r.json())
      .then((res) => {
        if (cancelled) return
        if (!res.data) {
          setError(res.error ?? 'Attempt tidak ditemukan')
          setLoading(false)
          return
        }
        setAttempt(res.data.attempt)
        setTitle(res.data.assessment.title)
        setBlockCopyPaste(res.data.assessment.blockCopyPaste)
        setDetectTabSwitch(res.data.assessment.detectTabSwitch)
        setQuestions(res.data.questions)
        const initialAnswers: Record<string, string | null> = {}
        for (const a of res.data.answers as AnswerRow[]) {
          initialAnswers[a.questionId] = a.answer
        }
        setAnswers(initialAnswers)
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [attemptId])

  // ── Simpan jawaban ──────────────────────────────────────────────────────
  const saveAnswer = useCallback(
    async (questionId: string, value: string) => {
      setSavingQuestionId(questionId)
      const res = await fetch(`/api/assessments/attempts/${attemptId}/answers/${questionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer: value }),
      })
      setSavingQuestionId(null)
      if (res.status === 410) {
        // Waktu habis di server — refresh state attempt supaya UI ikut terkunci.
        const data = await fetch(`/api/assessments/attempts/${attemptId}`).then((r) => r.json())
        if (data.data) setAttempt(data.data.attempt)
      }
    },
    [attemptId]
  )

  // Pilihan ganda / benar-salah: simpan langsung begitu dipilih.
  const selectAnswer = (questionId: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }))
    void saveAnswer(questionId, value)
  }

  // Isian singkat: simpan otomatis setelah jeda mengetik, supaya jawaban yang
  // sedang diketik tidak hilang saat waktu habis atau tab ditutup.
  const flushDraft = useCallback(
    async (questionId: string) => {
      const timer = draftTimers.current.get(questionId)
      if (timer) clearTimeout(timer)
      draftTimers.current.delete(questionId)
      const draft = pendingDrafts.current.get(questionId)
      if (draft === undefined) return
      pendingDrafts.current.delete(questionId)
      await saveAnswer(questionId, draft.trim()) // string kosong = hapus jawaban
    },
    [saveAnswer]
  )

  const flushAllDrafts = useCallback(
    () =>
      Promise.all([...pendingDrafts.current.keys()].map((questionId) => flushDraft(questionId))),
    [flushDraft]
  )

  const editDraft = (questionId: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }))
    pendingDrafts.current.set(questionId, value)
    const timer = draftTimers.current.get(questionId)
    if (timer) clearTimeout(timer)
    draftTimers.current.set(
      questionId,
      setTimeout(() => void flushDraft(questionId), DRAFT_SAVE_DELAY_MS)
    )
  }

  useEffect(() => {
    const timers = draftTimers.current
    return () => timers.forEach((t) => clearTimeout(t))
  }, [])

  // ── Submit final ────────────────────────────────────────────────────────
  const doSubmit = useCallback(async () => {
    setSubmitting(true)
    await flushAllDrafts() // kirim dulu jawaban isian yang belum tersimpan
    const res = await fetch(`/api/assessments/attempts/${attemptId}/submit`, { method: 'POST' })
    const data = await res.json()
    setSubmitting(false)
    if (res.ok) {
      setAttempt((prev) =>
        prev
          ? {
              ...prev,
              status: data.data.status,
              score: data.data.score,
              maxScore: data.data.maxScore,
              needsManualGrading: data.data.needsManualGrading,
            }
          : prev
      )
    }
  }, [attemptId, flushAllDrafts])

  // ── Timer ───────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!attempt || attempt.status !== 'IN_PROGRESS') return
    const expiresAt = new Date(attempt.expiresAt).getTime()

    const tick = () => {
      const left = expiresAt - Date.now()
      setMsLeft(Math.max(0, left))
      if (left <= 0) {
        doSubmit()
      }
    }
    tick()
    const interval = setInterval(tick, 1000)
    return () => clearInterval(interval)
  }, [attempt, doSubmit])

  // ── Anti-cheat (tab-switch/blur, copy-paste) ────────────────────────────
  const { flush: flushEvents } = useAntiCheatCapture({
    postUrl: `/api/assessments/attempts/${attemptId}/events`,
    active: attempt?.status === 'IN_PROGRESS',
    detectTabSwitch,
    blockCopyPaste,
  })

  const handleSubmitClick = () => {
    const answeredCount = Object.values(answers).filter((a) => a && a.trim()).length
    const msg =
      answeredCount < questions.length
        ? `Masih ada ${questions.length - answeredCount} soal yang belum dijawab. Tetap submit?`
        : 'Submit jawaban sekarang? Tidak bisa diubah lagi setelah ini.'
    if (!confirm(msg)) return
    flushEvents()
    doSubmit()
  }

  if (loading) return <p className="text-center text-gray-400 py-20">Memuat ujian…</p>
  if (error) {
    return (
      <div className="text-center py-20">
        <p className="text-red-600 mb-3">{error}</p>
        <button
          onClick={() => router.push(`/assessments/${assessmentId}`)}
          className="text-brand-600 hover:underline"
        >
          Kembali ke daftar ujian
        </button>
      </div>
    )
  }
  if (!attempt) return null

  if (attempt.status !== 'IN_PROGRESS') {
    return (
      <div className="text-center py-20 bg-white border border-gray-200 rounded-xl">
        <p className="text-lg font-semibold text-gray-900 mb-1">
          {attempt.status === 'AUTO_SUBMITTED' ? 'Waktu Habis' : 'Ujian Selesai'}
        </p>
        <p
          className={`text-3xl font-bold text-brand-600 ${attempt.needsManualGrading ? 'mb-1' : 'mb-4'}`}
        >
          {attempt.score ?? '-'} / {attempt.maxScore}
        </p>
        {attempt.needsManualGrading && (
          <p className="text-sm text-amber-600 mb-4">
            Skor sementara — ada jawaban isian singkat yang masih menunggu dinilai guru. Skor akan
            diperbarui dan kamu akan dinotifikasi.
          </p>
        )}
        <button
          onClick={() => router.push(`/assessments/${assessmentId}`)}
          className="text-sm text-brand-600 hover:underline"
        >
          Kembali ke daftar ujian
        </button>
      </div>
    )
  }

  const question = questions[currentIndex]
  const totalSec = Math.floor(msLeft / 1000)
  const minutes = Math.floor(totalSec / 60)
  const seconds = totalSec % 60
  const isLowTime = totalSec <= 60

  return (
    <div>
      <div className="flex items-center justify-between mb-4 sticky top-0 bg-white/95 backdrop-blur py-2 z-10">
        <p className="font-semibold text-gray-900 truncate">{title}</p>
        <span
          className={`text-sm font-mono font-bold px-3 py-1 rounded-lg ${
            isLowTime ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-700'
          }`}
        >
          {minutes}:{String(seconds).padStart(2, '0')}
        </span>
      </div>

      <div className="flex gap-1.5 flex-wrap mb-4">
        {questions.map((q, idx) => (
          <button
            key={q.id}
            onClick={() => setCurrentIndex(idx)}
            className={`w-8 h-8 rounded-lg text-xs font-medium flex items-center justify-center ${
              idx === currentIndex
                ? 'bg-brand-600 text-white'
                : answers[q.id]
                  ? 'bg-green-100 text-green-700'
                  : 'bg-gray-100 text-gray-500'
            }`}
          >
            {idx + 1}
          </button>
        ))}
      </div>

      {question && (
        <div className="bg-white border border-gray-200 rounded-xl p-6">
          <p className="text-xs text-gray-400 mb-2">
            Soal {currentIndex + 1} dari {questions.length}
          </p>
          <p className="text-gray-900 mb-4 select-none">{question.content}</p>
          {question.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={question.imageUrl} alt="" className="max-w-full rounded-lg mb-4" />
          )}
          {question.type === 'SHORT_ANSWER' ? (
            <div className="space-y-1.5">
              <input
                key={question.id}
                type="text"
                maxLength={500}
                value={answers[question.id] ?? ''}
                onChange={(e) => editDraft(question.id, e.target.value)}
                onBlur={() => void flushDraft(question.id)}
                placeholder="Ketik jawabanmu"
                className="w-full px-4 py-3 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
              <p className="text-xs text-gray-400">
                Jawaban ini akan dinilai manual oleh guru setelah ujian selesai.
                {savingQuestionId === question.id && ' Menyimpan…'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {(question.options ?? []).map((opt) => (
                <label
                  key={opt}
                  className={`flex items-center gap-3 border rounded-lg px-4 py-3 cursor-pointer select-none ${
                    answers[question.id] === opt
                      ? 'border-brand-500 bg-brand-50'
                      : 'border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <input
                    type="radio"
                    name={question.id}
                    checked={answers[question.id] === opt}
                    onChange={() => selectAnswer(question.id, opt)}
                    className="w-4 h-4 text-brand-600"
                  />
                  <span className="text-sm text-gray-800">{opt}</span>
                  {savingQuestionId === question.id && (
                    <span className="text-xs text-gray-400 ml-auto">Menyimpan…</span>
                  )}
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex items-center justify-between mt-4">
        <button
          onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
          disabled={currentIndex === 0}
          className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-600 disabled:opacity-40"
        >
          ← Sebelumnya
        </button>
        {currentIndex < questions.length - 1 ? (
          <button
            onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
            className="px-4 py-2 bg-gray-700 hover:bg-gray-800 text-white rounded-lg text-sm"
          >
            Berikutnya →
          </button>
        ) : (
          <button
            onClick={handleSubmitClick}
            disabled={submitting}
            className="px-6 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-semibold rounded-lg text-sm"
          >
            {submitting ? 'Mengirim…' : 'Submit Ujian'}
          </button>
        )}
      </div>
    </div>
  )
}
