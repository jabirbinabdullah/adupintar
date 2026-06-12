'use client'

import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import useSocket from '@/hooks/useSocket'
import type { Question } from '@/pages/api/quizzes'
import Leaderboard from '@/components/Leaderboard'

type Player = { id: string; name: string }
type Scores = Record<string, number>
type GameState = 'lobby' | 'in_progress' | 'finished'
type ClientQuestion = Omit<Question, 'correctAnswer'> & { timeLimit?: number; difficulty?: string }

export default function QuizPage() {
  const params = useParams()
  const quizId = Array.isArray(params?.quizId) ? params.quizId[0] : (params?.quizId ?? '')
  const router = useRouter()
  const searchParams = useSearchParams()
  const matchId = searchParams?.get('matchId') ?? undefined
  const socket = useSocket()
  const { data: session } = useSession()

  const [name, setName] = useState('')
  const [players, setPlayers] = useState<Player[]>([])
  const [hasJoined, setHasJoined] = useState(false)
  const [isHost, setIsHost] = useState(false)
  const [gameState, setGameState] = useState<GameState>('lobby')
  const [currentQuestion, setCurrentQuestion] = useState<ClientQuestion | null>(null)
  const [scores, setScores] = useState<Scores>({})
  const [hasAnswered, setHasAnswered] = useState(false)
  const [answerResult, setAnswerResult] = useState<boolean | null>(null)
  const [timePerQuestion, setTimePerQuestion] = useState(30)
  const [timeLeft, setTimeLeft] = useState<number | null>(null)
  const [questionTimeLimit, setQuestionTimeLimit] = useState<number | null>(null)

  useEffect(() => {
    if (!socket) return
    socket.on('update-player-list', (list: Player[]) => {
      setPlayers(list)
      if (socket.id === list[0]?.id) setIsHost(true)
    })
    socket.on('quiz-started', ({ timePerQuestion: tpq }: { timePerQuestion: number }) => {
      setTimePerQuestion(tpq)
      setGameState('in_progress')
    })
    socket.on('new-question', (q: ClientQuestion) => {
      setCurrentQuestion(q)
      setHasAnswered(false)
      setAnswerResult(null)
      const limit = q.timeLimit ?? timePerQuestion
      setTimeLeft(limit)
      setQuestionTimeLimit(limit)
    })
    socket.on('update-scores', (s: Scores) => setScores(s))
    socket.on('answer-result', ({ correct }: { correct: boolean }) => setAnswerResult(correct))
    socket.on('quiz-finished', (s: Scores) => {
      setScores(s)
      setGameState('finished')
    })
    return () => {
      ;[
        'update-player-list',
        'quiz-started',
        'new-question',
        'update-scores',
        'answer-result',
        'quiz-finished',
      ].forEach((e) => socket.off(e))
    }
  }, [socket])

  // Countdown timer per pertanyaan
  useEffect(() => {
    if (timeLeft === null || timeLeft <= 0) return
    const id = setTimeout(() => setTimeLeft((t) => (t !== null ? t - 1 : null)), 1000)
    return () => clearTimeout(id)
  }, [timeLeft])

  const handleJoin = () => {
    if (name.trim() && socket && quizId) {
      const userId = session?.user?.id
      socket.emit('join-room', { quizId, name, userId, matchId })
      setHasJoined(true)
    }
  }
  const handleStartQuiz = () => socket && isHost && socket.emit('start-quiz', quizId)
  const handleNextQuestion = () => socket && isHost && socket.emit('next-question', quizId)
  const handleSubmitAnswer = (i: number) => {
    if (socket && !hasAnswered) {
      const timeSpent =
        questionTimeLimit !== null && timeLeft !== null
          ? Math.max(1, questionTimeLimit - timeLeft)
          : undefined
      socket.emit('submit-answer', { quizId, answerIndex: i, timeSpent })
      setHasAnswered(true)
    }
  }

  const winner =
    Object.keys(scores).length > 0
      ? Object.entries(scores).reduce((w, [id, s]) => (s > w.score ? { id, score: s } : w), {
          id: '',
          score: -1,
        })
      : null
  const winnerName = winner ? players.find((p) => p.id === winner.id)?.name : null

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-2xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold text-gray-900 pb-4 border-b border-gray-200 mb-6 text-center">
          Kuis: <span className="text-brand-600">{quizId}</span>
        </h1>

        {gameState === 'lobby' && (
          <div className="space-y-6">
            {!hasJoined ? (
              <div className="bg-white border border-gray-200 rounded-2xl p-6 max-w-sm mx-auto space-y-3">
                <h2 className="font-semibold text-gray-800">Masukkan Nama</h2>
                <input
                  type="text"
                  value={name}
                  placeholder="Nama Anda"
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleJoin()}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
                <button
                  onClick={handleJoin}
                  className="w-full py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-lg transition-colors"
                >
                  Gabung
                </button>
              </div>
            ) : (
              <div className="text-center">
                <p className="text-gray-700 font-medium">
                  Selamat datang, <span className="text-brand-600">{name}</span>!
                </p>
                <p className="text-sm text-gray-400 mt-1">Menunggu host memulai kuis...</p>
              </div>
            )}

            <div className="bg-white border border-gray-200 rounded-2xl p-5">
              <h3 className="font-semibold text-gray-700 mb-3">Pemain ({players.length})</h3>
              <ul className="space-y-2">
                {players.map((p, i) => (
                  <li key={p.id} className="flex items-center gap-2 text-sm">
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold ${i === 0 ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-500'}`}
                    >
                      {i + 1}
                    </span>
                    <span className="text-gray-800">{p.name}</span>
                    {i === 0 && <span className="text-xs text-brand-500 font-medium">Host</span>}
                  </li>
                ))}
              </ul>
            </div>

            {isHost && hasJoined && (
              <div className="text-center">
                <button
                  onClick={handleStartQuiz}
                  className="px-8 py-3 bg-green-600 hover:bg-green-700 text-white font-bold rounded-xl text-lg transition-colors shadow-sm"
                >
                  Mulai Kuis!
                </button>
              </div>
            )}
          </div>
        )}

        {gameState === 'in_progress' && currentQuestion && (
          <div className="space-y-6">
            <div className="bg-white border border-gray-200 rounded-2xl p-6">
              <div className="flex items-center justify-between mb-4">
                <p className="text-lg font-semibold text-gray-900 flex-1">{currentQuestion.text}</p>
                {timeLeft !== null && timeLeft <= 10 && (
                  <span
                    className={`ml-4 text-2xl font-bold tabular-nums transition-colors ${timeLeft <= 5 ? 'text-red-600 animate-pulse' : 'text-orange-500'}`}
                  >
                    {timeLeft}s
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                {currentQuestion.options.map((opt, i) => (
                  <button
                    key={i}
                    onClick={() => handleSubmitAnswer(i)}
                    disabled={hasAnswered}
                    className="py-4 px-3 border-2 border-gray-200 hover:border-brand-400 hover:bg-brand-50 disabled:opacity-60 disabled:cursor-not-allowed text-sm font-medium text-gray-700 rounded-xl transition-colors text-center"
                  >
                    {opt}
                  </button>
                ))}
              </div>
              {hasAnswered && (
                <div
                  className={`mt-4 text-center text-sm font-semibold py-2 rounded-lg ${answerResult === null ? '' : answerResult ? 'text-green-700 bg-green-50' : 'text-red-700 bg-red-50'}`}
                >
                  {answerResult === null
                    ? ''
                    : answerResult
                      ? '✅ Jawaban Benar!'
                      : '❌ Jawaban Salah.'}{' '}
                  Menunggu pertanyaan berikutnya...
                </div>
              )}
            </div>
            {isHost && hasAnswered && (
              <div className="text-center">
                <button
                  onClick={handleNextQuestion}
                  className="px-6 py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-lg transition-colors"
                >
                  Pertanyaan Berikutnya →
                </button>
              </div>
            )}
            <Leaderboard scores={scores} players={players} />
          </div>
        )}

        {gameState === 'finished' && (
          <div className="space-y-6 text-center">
            <div className="bg-white border border-gray-200 rounded-2xl p-8">
              <p className="text-4xl mb-3">🏆</p>
              <h2 className="text-xl font-bold text-gray-900">Kuis Selesai!</h2>
              {winnerName && (
                <p className="text-gray-600 mt-2">
                  Pemenang: <span className="font-bold text-brand-600">{winnerName}</span> dengan{' '}
                  <span className="font-bold">{winner?.score}</span> poin
                </p>
              )}
            </div>
            <Leaderboard scores={scores} players={players} />
            <button
              onClick={() => router.push('/')}
              className="px-6 py-2.5 bg-gray-200 hover:bg-gray-300 text-gray-700 font-semibold rounded-lg transition-colors"
            >
              Kembali ke Beranda
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
