'use client'

import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import useSocket from '@/hooks/useSocket'
import { useAntiCheatCapture } from '@/hooks/useAntiCheatCapture'
import type { RoomQuestion } from '@/lib/roomStore'
import Leaderboard from '@/components/Leaderboard'
import QuestionImage from '@/components/QuestionImage'
import EngagementPrompt from '@/components/EngagementPrompt'
import { Trophy } from '@/components/icons'

type Player = { id: string; name: string }
type Scores = Record<string, number>
type GameState = 'lobby' | 'in_progress' | 'finished'
// Bentuk soal yang dikirim server lewat forClient() — tanpa kunci dan pembahasan
type ClientQuestion = Omit<RoomQuestion, 'correctAnswer' | 'explanation'> & {
  index: number
  // Hanya pada soal susulan untuk koneksi yang mengambil alih di tengah kuis
  timeLeft?: number
  alreadyAnswered?: boolean
}
type AnswerResult = { questionIndex: number; correct: boolean; xpAwarded?: number }
type JoinPayload = { quizId: string; name: string; userId?: string; matchId?: string }

export default function QuizPage() {
  const params = useParams()
  const quizId = Array.isArray(params?.quizId) ? params.quizId[0] : (params?.quizId ?? '')
  const router = useRouter()
  const searchParams = useSearchParams()
  const matchId = searchParams?.get('matchId') ?? undefined
  const competitionId = searchParams?.get('competitionId') ?? undefined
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
  // Jawaban yang terlambat dibuang server, jadi "terkirim" menunggu konfirmasinya
  const [answerReceived, setAnswerReceived] = useState(false)
  // Hasil jawaban baru datang setelah soalnya ditutup, jadi menyebut nomor soalnya
  const [lastResult, setLastResult] = useState<AnswerResult | null>(null)
  const [timePerQuestion, setTimePerQuestion] = useState(30)
  // Dibaca di handler 'new-question' (lihat efek socket di bawah), yang hanya
  // di-pasang sekali per koneksi socket — closure-nya bisa jadi stale kalau
  // baca state langsung, jadi dibaca lewat ref yang selalu berisi nilai terbaru.
  const timePerQuestionRef = useRef(timePerQuestion)
  const [timeLeft, setTimeLeft] = useState<number | null>(null)
  const [questionTimeLimit, setQuestionTimeLimit] = useState<number | null>(null)
  const [spectatorCount, setSpectatorCount] = useState(0)
  const [linkCopied, setLinkCopied] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  // Reconnect memberi socket.id baru yang belum ada di room — data join disimpan
  // untuk dikirim ulang. Ref, karena dibaca dari handler socket di bawah.
  const joinPayloadRef = useRef<JoinPayload | null>(null)
  const needsRejoinRef = useRef(false)
  const questionIndexRef = useRef<number | null>(null)

  // Anti-cheat (Fase 9.3) — hanya untuk match live kompetisi tipe QUIZ (matchId &
  // competitionId ada di query string), bukan untuk sesi kuis santai berdiri sendiri.
  useAntiCheatCapture({
    postUrl:
      matchId && competitionId
        ? `/api/competitions/${competitionId}/matches/${matchId}/cheat-events`
        : '',
    active: Boolean(matchId && competitionId) && hasJoined && gameState !== 'finished',
    detectTabSwitch: true,
    blockCopyPaste: true,
  })

  const spectatorUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/quiz/${quizId}/spectate` : ''

  const copySpectatorLink = async () => {
    await navigator.clipboard.writeText(spectatorUrl)
    setLinkCopied(true)
    setTimeout(() => setLinkCopied(false), 2000)
  }

  useEffect(() => {
    if (!socket) return
    socket.on('update-player-list', (list: Player[]) => {
      setPlayers(list)
      // Bisa turun lagi: setelah join ulang, pemain ini ada di urutan belakang.
      setIsHost(socket.id === list[0]?.id)
    })
    socket.on('quiz-started', ({ timePerQuestion: tpq }: { timePerQuestion: number }) => {
      timePerQuestionRef.current = tpq
      setTimePerQuestion(tpq)
      setGameState('in_progress')
      setNotice(null)
      setLastResult(null)
    })
    socket.on('new-question', (q: ClientQuestion) => {
      questionIndexRef.current = q.index
      setNotice(null)
      setCurrentQuestion(q)
      setHasAnswered(Boolean(q.alreadyAnswered))
      setAnswerReceived(Boolean(q.alreadyAnswered))
      const limit = q.timeLimit ?? timePerQuestionRef.current
      setTimeLeft(q.timeLeft ?? limit)
      setQuestionTimeLimit(limit)
    })
    socket.on('update-scores', (s: Scores) => setScores(s))
    socket.on('answer-received', ({ questionIndex }: { questionIndex: number }) => {
      if (questionIndex === questionIndexRef.current) setAnswerReceived(true)
    })
    socket.on('answer-result', (result: AnswerResult) => setLastResult(result))
    socket.on('answer-rejected', ({ questionIndex }: { questionIndex: number }) => {
      if (questionIndex !== questionIndexRef.current) return
      setHasAnswered(false)
      setNotice('Jawaban belum terkirim. Silakan pilih lagi.')
    })
    socket.on('disconnect', () => {
      // Hanya setelah pernah join. Koneksi pertama tidak ikut: join-room yang
      // diemit sebelum tersambung sudah dibuffer oleh socket.io.
      needsRejoinRef.current = joinPayloadRef.current !== null
    })
    socket.on('connect', () => {
      if (!needsRejoinRef.current) return
      needsRejoinRef.current = false
      socket.emit(
        'join-room',
        joinPayloadRef.current,
        ({ quizRunning }: { quizRunning: boolean }) => {
          if (quizRunning || questionIndexRef.current === null) return
          questionIndexRef.current = null
          setCurrentQuestion(null)
          setGameState('lobby')
          setNotice('Koneksi sempat terputus dan sesi kuis sudah berakhir.')
        }
      )
    })
    socket.on('player-replaced', () => {
      // Setelah kuis selesai (ref sudah null) layar hasil dibiarkan.
      if (!joinPayloadRef.current) return
      // Jangan merebut tempatnya lagi secara otomatis saat reconnect.
      joinPayloadRef.current = null
      needsRejoinRef.current = false
      questionIndexRef.current = null
      setHasJoined(false)
      setIsHost(false)
      setPlayers([])
      setCurrentQuestion(null)
      setLastResult(null)
      setGameState('lobby')
      setNotice('Akun ini bergabung dari tab atau perangkat lain. Kuis dilanjutkan di sana.')
    })
    socket.on('quiz-finished', (s: Scores) => {
      joinPayloadRef.current = null
      setScores(s)
      setGameState('finished')
    })
    socket.on('update-spectator-count', (count: number) => setSpectatorCount(count))
    return () => {
      ;[
        'update-player-list',
        'quiz-started',
        'new-question',
        'update-scores',
        'answer-received',
        'answer-result',
        'answer-rejected',
        'disconnect',
        'connect',
        'player-replaced',
        'quiz-finished',
        'update-spectator-count',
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
      joinPayloadRef.current = { quizId, name, userId, matchId }
      socket.emit('join-room', joinPayloadRef.current)
      setHasJoined(true)
    }
  }
  const handleStartQuiz = () => socket && isHost && socket.emit('start-quiz', quizId)
  const handleNextQuestion = () => socket && isHost && socket.emit('next-question', quizId)
  const handleSubmitAnswer = (i: number) => {
    if (socket && !hasAnswered && currentQuestion) {
      const timeSpent =
        questionTimeLimit !== null && timeLeft !== null
          ? Math.max(1, questionTimeLimit - timeLeft)
          : undefined
      socket.emit('submit-answer', {
        quizId,
        answerIndex: i,
        timeSpent,
        questionIndex: currentQuestion.index,
      })
      setHasAnswered(true)
      setNotice(null)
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

  // Di layar soal yang dikabarkan hasil soal sebelumnya; di layar selesai, soal terakhir.
  const shownResultIndex = currentQuestion
    ? currentQuestion.index - (gameState === 'finished' ? 0 : 1)
    : null
  const resultBanner = lastResult && lastResult.questionIndex === shownResultIndex && (
    <p
      className={`text-center text-sm font-semibold py-2 rounded-lg ${lastResult.correct ? 'text-green-700 bg-green-50' : 'text-red-700 bg-red-50'}`}
    >
      {gameState === 'finished' ? 'Soal terakhir' : 'Soal sebelumnya'}:{' '}
      {lastResult.correct
        ? `✅ Jawaban Benar! +${lastResult.xpAwarded ?? 0} XP`
        : '❌ Jawaban Salah.'}
    </p>
  )

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-2xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between pb-4 border-b border-gray-200 mb-6">
          <h1 className="text-2xl font-bold text-gray-900 text-center flex-1">
            Kuis: <span className="text-brand-600">{quizId}</span>
          </h1>
          {spectatorCount > 0 && (
            <span className="text-xs text-gray-400 flex items-center gap-1">
              <span>👁</span>
              <span>{spectatorCount} menonton</span>
            </span>
          )}
        </div>

        {notice && (
          <div
            role="alert"
            className="mb-4 text-center text-sm font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg py-2 px-3"
          >
            {notice}
          </div>
        )}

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

            {hasJoined && (
              <div className="bg-gray-50 border border-dashed border-gray-300 rounded-2xl p-4 text-center space-y-2">
                <p className="text-xs text-gray-500">
                  Ajak orang lain menonton kuis ini secara live
                </p>
                <button
                  onClick={copySpectatorLink}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700 border border-brand-200 bg-white hover:bg-brand-50 rounded-lg px-3 py-1.5 transition-colors"
                >
                  {linkCopied ? (
                    <>✓ Link disalin!</>
                  ) : (
                    <>
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        className="w-4 h-4"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"
                        />
                      </svg>
                      Salin Link Penonton
                    </>
                  )}
                </button>
              </div>
            )}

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
            {resultBanner}
            <div className="bg-white border border-gray-200 rounded-2xl p-6">
              <div className="flex items-center justify-between mb-4">
                <p className="text-lg font-semibold text-gray-900 flex-1">
                  {currentQuestion.content}
                </p>
                {timeLeft !== null && timeLeft <= 10 && (
                  <span
                    className={`ml-4 text-2xl font-bold tabular-nums transition-colors ${timeLeft <= 5 ? 'text-red-600 animate-pulse' : 'text-orange-500'}`}
                  >
                    {timeLeft}s
                  </span>
                )}
              </div>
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
                  {answerReceived
                    ? '✓ Jawaban terkirim. Hasilnya muncul setelah soal berakhir.'
                    : 'Mengirim jawaban...'}
                </p>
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
              <Trophy className="w-10 h-10 mx-auto mb-3 text-amber-500" />
              <h2 className="text-xl font-bold text-gray-900">Kuis Selesai!</h2>
              {winnerName && (
                <p className="text-gray-600 mt-2">
                  Pemenang: <span className="font-bold text-brand-600">{winnerName}</span> dengan{' '}
                  <span className="font-bold">{winner?.score}</span> poin
                </p>
              )}
            </div>
            {resultBanner}
            <Leaderboard scores={scores} players={players} />
            <EngagementPrompt />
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
