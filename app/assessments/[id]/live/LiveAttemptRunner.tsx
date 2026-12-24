'use client'

import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import useSocket from '@/hooks/useSocket'
import { useAntiCheatCapture } from '@/hooks/useAntiCheatCapture'
import QuestionImage from '@/components/QuestionImage'

type GameState = 'not_joined' | 'lobby' | 'in_progress' | 'finished'
type ClientQuestion = {
  content: string
  options: string[]
  imageUrl?: string | null
  index: number
  total: number
  timeLimit?: number
}
type FinishedResult = { score: number; totalXp: number; currentStreak: number }

export default function LiveAttemptRunner({
  assessmentId,
  blockCopyPaste,
  detectTabSwitch,
}: {
  assessmentId: string
  blockCopyPaste: boolean
  detectTabSwitch: boolean
}) {
  const router = useRouter()
  const { data: session } = useSession()
  const socket = useSocket()

  const [gameState, setGameState] = useState<GameState>('not_joined')
  const [error, setError] = useState('')
  const [playerCount, setPlayerCount] = useState(0)
  const [currentQuestion, setCurrentQuestion] = useState<ClientQuestion | null>(null)
  const [hasAnswered, setHasAnswered] = useState(false)
  const [attemptId, setAttemptId] = useState<string | null>(null)
  const [timeLeft, setTimeLeft] = useState<number | null>(null)
  const [result, setResult] = useState<FinishedResult | null>(null)

  useAntiCheatCapture({
    postUrl: attemptId ? `/api/assessments/attempts/${attemptId}/events` : '',
    active: Boolean(attemptId) && gameState !== 'finished',
    detectTabSwitch,
    blockCopyPaste,
  })

  useEffect(() => {
    if (!socket || gameState === 'not_joined') return

    socket.on('quiz-error', (msg: string) => setError(msg))
    socket.on('update-player-list', (list: unknown[]) => {
      setPlayerCount(list.length)
      setGameState((s) => (s === 'not_joined' ? s : 'lobby'))
    })
    socket.on('assessment-attempt-assigned', ({ attemptId: id }: { attemptId: string }) => {
      setAttemptId(id)
    })
    socket.on('quiz-started', () => setGameState('in_progress'))
    socket.on('new-question', (q: ClientQuestion) => {
      setCurrentQuestion(q)
      setHasAnswered(false)
      setTimeLeft(q.timeLimit ?? null)
    })
    socket.on('answer-result', () => setHasAnswered(true))
    socket.on('quiz-finished', (r: FinishedResult) => {
      setResult(r)
      setGameState('finished')
    })

    return () => {
      ;[
        'quiz-error',
        'update-player-list',
        'assessment-attempt-assigned',
        'quiz-started',
        'new-question',
        'answer-result',
        'quiz-finished',
      ].forEach((e) => socket.off(e))
    }
  }, [socket, gameState])

  useEffect(() => {
    if (timeLeft === null || timeLeft <= 0) return
    const t = setTimeout(() => setTimeLeft((v) => (v !== null ? v - 1 : null)), 1000)
    return () => clearTimeout(t)
  }, [timeLeft])

  const handleJoin = () => {
    if (!socket || !session?.user) return
    if (!confirm('Gabung sesi ujian live sekarang? Ikuti instruksi gurumu untuk memulai.')) return
    socket.emit('join-room', {
      quizId: assessmentId,
      name: session.user.name ?? 'Siswa',
      userId: session.user.id,
      assessmentId,
    })
    setGameState('lobby')
  }

  const handleSubmitAnswer = (i: number) => {
    if (!socket || hasAnswered || !currentQuestion) return
    socket.emit('submit-answer', {
      quizId: assessmentId,
      answerIndex: i,
      questionIndex: currentQuestion.index,
    })
    setHasAnswered(true)
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700 max-w-lg">
        {error}
      </div>
    )
  }

  if (gameState === 'not_joined') {
    return (
      <div className="bg-white border border-gray-200 rounded-xl p-6 max-w-lg space-y-4">
        {(blockCopyPaste || detectTabSwitch) && (
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-xs text-yellow-800">
            <p className="font-medium mb-1">⚠ Aturan Ujian</p>
            <ul className="list-disc list-inside space-y-0.5">
              {detectTabSwitch && <li>Jangan berpindah tab atau aplikasi lain — akan tercatat</li>}
              {blockCopyPaste && <li>Copy-paste dinonaktifkan selama ujian</li>}
              <li>Skor & jawaban benar baru terlihat setelah sesi selesai</li>
            </ul>
          </div>
        )}
        <button
          onClick={handleJoin}
          className="w-full px-4 py-3 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-lg"
        >
          Gabung Sesi Live
        </button>
      </div>
    )
  }

  if (gameState === 'lobby') {
    return (
      <div className="bg-white border border-gray-200 rounded-2xl p-6 text-center max-w-lg">
        <p className="text-gray-700 font-medium">Menunggu guru memulai sesi…</p>
        <p className="text-sm text-gray-400 mt-1">{playerCount} siswa sudah bergabung</p>
      </div>
    )
  }

  if (gameState === 'in_progress' && currentQuestion) {
    return (
      <div className="max-w-lg space-y-4">
        <div className="bg-white border border-gray-200 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <p className="text-xs text-gray-400">
              Soal {currentQuestion.index + 1} / {currentQuestion.total}
            </p>
            {timeLeft !== null && timeLeft <= 10 && (
              <span
                className={`text-xl font-bold tabular-nums ${timeLeft <= 5 ? 'text-red-600 animate-pulse' : 'text-orange-500'}`}
              >
                {timeLeft}s
              </span>
            )}
          </div>
          <p className="text-lg font-semibold text-gray-900 select-none mb-4">
            {currentQuestion.content}
          </p>
          <QuestionImage url={currentQuestion.imageUrl} />
          <div className="grid grid-cols-2 gap-3">
            {currentQuestion.options.map((opt, i) => (
              <button
                key={i}
                onClick={() => handleSubmitAnswer(i)}
                disabled={hasAnswered || timeLeft === 0}
                className="py-4 px-3 border-2 border-gray-200 hover:border-brand-400 hover:bg-brand-50 disabled:opacity-60 disabled:cursor-not-allowed text-sm font-medium text-gray-700 rounded-xl transition-colors text-center"
              >
                {opt}
              </button>
            ))}
          </div>
          {hasAnswered && (
            <p className="mt-4 text-center text-sm font-medium text-brand-600 bg-brand-50 py-2 rounded-lg">
              ✓ Jawaban tersimpan. Menunggu soal berikutnya…
            </p>
          )}
        </div>
      </div>
    )
  }

  if (gameState === 'finished' && result) {
    return (
      <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center max-w-lg space-y-3">
        <p className="text-xl font-bold text-gray-900">Sesi Selesai!</p>
        <p className="text-3xl font-bold text-brand-600">{result.score}</p>
        <p className="text-sm text-gray-500">Total XP kamu sekarang: {result.totalXp}</p>
        <button
          onClick={() => router.push('/assessments')}
          className="px-6 py-2.5 bg-gray-200 hover:bg-gray-300 text-gray-700 font-semibold rounded-lg transition-colors"
        >
          Kembali ke Daftar Ujian
        </button>
      </div>
    )
  }

  return <p className="text-sm text-gray-400">Memuat…</p>
}
