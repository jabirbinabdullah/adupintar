'use client'

import { useEffect, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import EngagementPrompt from '@/components/EngagementPrompt'
import { Trophy } from '@/components/icons'

type AttemptQuestion = {
  id: string
  content: string
  imageUrl: string | null
  type: 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER'
  options: string[] | null
  timeLimit: number
  points: number
}

type AttemptState = {
  id: string
  status: 'IN_PROGRESS' | 'FINISHED'
  currentQuestionIndex: number
  totalQuestions: number
  scoreSoFar: number
  finalScore: number | null
}

type AnswerResponse = {
  correct: boolean
  correctAnswer: string
  explanation: string | null
  hint?: string
  pointsAwarded: number
  xpAwarded?: number
  next: AttemptQuestion | null
  finished: boolean
  totalScore?: number
  totalXp?: number
}

export default function SoloRunner({
  quizId,
  quizName,
  attemptId: initialAttemptId,
  finishHref = '/solo',
}: {
  quizId: string
  quizName: string
  attemptId?: string
  finishHref?: string
}) {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // Penolakan sementara: soalnya tetap di layar supaya bisa dicoba lagi
  const [notice, setNotice] = useState('')
  const [attemptId, setAttemptId] = useState<string | null>(initialAttemptId ?? null)
  const [attempt, setAttempt] = useState<AttemptState | null>(null)
  const [question, setQuestion] = useState<AttemptQuestion | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [shortAnswer, setShortAnswer] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<AnswerResponse | null>(null)
  const [timeLeft, setTimeLeft] = useState<number | null>(null)
  const [questionStartedAt, setQuestionStartedAt] = useState<number>(Date.now())
  const [finished, setFinished] = useState(false)
  const [finalScore, setFinalScore] = useState<number | null>(null)
  const [finalXp, setFinalXp] = useState<number | null>(null)

  const loadCurrent = useCallback(async (id: string) => {
    const res = await fetch(`/api/quizzes/attempts/${id}`)
    const json = await res.json()
    if (!json.data) {
      setError(json.error ?? 'Attempt tidak ditemukan')
      return
    }
    setAttempt(json.data.attempt)
    if (json.data.attempt.status === 'FINISHED') {
      setFinished(true)
      setFinalScore(json.data.attempt.finalScore)
    } else {
      setQuestion(json.data.currentQuestion)
      setTimeLeft(json.data.currentQuestion?.timeLimit ?? null)
      setQuestionStartedAt(Date.now())
    }
  }, [])

  // ── Mulai/lanjutkan attempt ─────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false
    async function start() {
      if (initialAttemptId) {
        if (!cancelled) {
          await loadCurrent(initialAttemptId)
          setLoading(false)
        }
        return
      }
      const res = await fetch(`/api/quizzes/${quizId}/attempts`, { method: 'POST' })
      const json = await res.json()
      if (cancelled) return
      if (!json.data) {
        setError(json.error ?? 'Gagal memulai kuis')
        setLoading(false)
        return
      }
      setAttemptId(json.data.attemptId)
      await loadCurrent(json.data.attemptId)
      setLoading(false)
    }
    start()
    return () => {
      cancelled = true
    }
  }, [quizId, initialAttemptId, loadCurrent])

  // ── Countdown timer per pertanyaan (kosmetik, sisi client) ──────────────
  useEffect(() => {
    if (timeLeft === null || timeLeft <= 0 || result) return
    const id = setTimeout(() => setTimeLeft((t) => (t !== null ? t - 1 : null)), 1000)
    return () => clearTimeout(id)
  }, [timeLeft, result])

  const submitAnswer = async (answer: string) => {
    if (!attemptId || submitting || result) return
    setSubmitting(true)
    setNotice('')
    const timeSpent = Math.max(1, Math.round((Date.now() - questionStartedAt) / 1000))
    const res = await fetch(`/api/quizzes/attempts/${attemptId}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer, timeSpent }),
    })
    const json = await res.json()
    setSubmitting(false)
    if (res.status === 423) {
      setNotice(json.error)
      setSelected(null)
      return
    }
    if (!json.data) {
      setError(json.error ?? 'Gagal mengirim jawaban')
      return
    }
    setResult(json.data)
    if (json.data.finished) {
      setFinalScore(json.data.totalScore ?? null)
      setFinalXp(json.data.totalXp ?? null)
    }
  }

  const handleNext = () => {
    if (!result) return
    if (result.finished) {
      setFinished(true)
      setResult(null)
      return
    }
    setQuestion(result.next)
    setSelected(null)
    setShortAnswer('')
    setResult(null)
    setTimeLeft(result.next?.timeLimit ?? null)
    setQuestionStartedAt(Date.now())
    setAttempt((prev) =>
      prev
        ? {
            ...prev,
            currentQuestionIndex: prev.currentQuestionIndex + 1,
            scoreSoFar: prev.scoreSoFar + (result.pointsAwarded ?? 0),
          }
        : prev
    )
  }

  if (loading) return <p className="text-center text-gray-400 py-20">Memuat kuis…</p>
  if (error) {
    return (
      <div className="text-center py-20">
        <p className="text-red-600 mb-3">{error}</p>
        <button onClick={() => router.push(finishHref)} className="text-brand-600 hover:underline">
          Kembali
        </button>
      </div>
    )
  }

  if (finished) {
    return (
      <div className="space-y-6 text-center">
        <div className="bg-white border border-gray-200 rounded-2xl p-8">
          <Trophy className="w-10 h-10 mx-auto mb-3 text-amber-500" />
          <h2 className="text-xl font-bold text-gray-900">Kuis Selesai!</h2>
          <p className="text-gray-600 mt-2">
            Skor kamu:{' '}
            <span className="font-bold text-brand-600">
              {finalScore ?? attempt?.finalScore ?? 0}
            </span>
          </p>
          {finalXp !== null && (
            <p className="text-sm text-gray-400 mt-1">Total XP kamu sekarang: {finalXp}</p>
          )}
        </div>
        <EngagementPrompt />
        <button
          onClick={() => router.push(finishHref)}
          className="px-6 py-2.5 bg-gray-200 hover:bg-gray-300 text-gray-700 font-semibold rounded-lg transition-colors"
        >
          Kembali
        </button>
      </div>
    )
  }

  if (!question || !attempt) return null

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between pb-4 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-900">{quizName}</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            Soal {attempt.currentQuestionIndex + 1} dari {attempt.totalQuestions} · Skor:{' '}
            {attempt.scoreSoFar}
          </p>
        </div>
        {timeLeft !== null && timeLeft <= 10 && !result && (
          <span
            className={`text-2xl font-bold tabular-nums ${timeLeft <= 5 ? 'text-red-600 animate-pulse' : 'text-orange-500'}`}
          >
            {timeLeft}s
          </span>
        )}
      </div>

      <div className="bg-white border border-gray-200 rounded-2xl p-6">
        <p className="text-lg font-semibold text-gray-900 mb-4">{question.content}</p>
        {question.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={question.imageUrl} alt="" className="max-w-full rounded-lg mb-4" />
        )}

        {question.type === 'SHORT_ANSWER' ? (
          <div className="space-y-3">
            <input
              type="text"
              value={shortAnswer}
              onChange={(e) => setShortAnswer(e.target.value)}
              disabled={!!result}
              placeholder="Ketik jawabanmu"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:bg-gray-50"
            />
            {!result && (
              <button
                onClick={() => submitAnswer(shortAnswer.trim())}
                disabled={!shortAnswer.trim() || submitting}
                className="px-6 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-semibold rounded-lg text-sm"
              >
                Jawab
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(question.options ?? []).map((opt) => (
              <button
                key={opt}
                onClick={() => {
                  setSelected(opt)
                  submitAnswer(opt)
                }}
                disabled={!!result || submitting}
                className={`py-4 px-3 border-2 rounded-xl text-sm font-medium text-center transition-colors disabled:cursor-not-allowed ${
                  selected === opt
                    ? 'border-brand-500 bg-brand-50'
                    : 'border-gray-200 hover:border-brand-400 hover:bg-brand-50'
                } disabled:opacity-60`}
              >
                {opt}
              </button>
            ))}
          </div>
        )}

        {notice && (
          <p className="mt-4 text-center text-sm font-medium text-amber-800 bg-amber-50 py-2 px-3 rounded-lg">
            {notice}
          </p>
        )}

        {result && (
          <div className="mt-4 space-y-3">
            <div
              className={`text-center text-sm font-semibold py-2 rounded-lg ${
                result.correct ? 'text-green-700 bg-green-50' : 'text-red-700 bg-red-50'
              }`}
            >
              {result.correct
                ? `✅ Jawaban Benar! +${result.pointsAwarded} poin${result.xpAwarded !== undefined ? ` (+${result.pointsAwarded} XP)` : ''}`
                : `❌ Jawaban Salah. Jawaban benar: ${result.correctAnswer}`}
            </div>
            {result.explanation && (
              <p className="text-xs text-gray-500 text-center">{result.explanation}</p>
            )}
            {result.hint && (
              <p className="text-xs text-brand-700 bg-brand-50 border border-brand-100 rounded-lg px-3 py-2 text-center">
                💡 {result.hint}
              </p>
            )}
            <div className="text-center">
              <button
                onClick={handleNext}
                className="px-6 py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-lg transition-colors"
              >
                {result.finished ? 'Lihat Hasil →' : 'Soal Berikutnya →'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
