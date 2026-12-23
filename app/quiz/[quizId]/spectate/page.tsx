'use client'

import { useParams, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import useSocket from '@/hooks/useSocket'
import Leaderboard from '@/components/Leaderboard'
import QuestionImage from '@/components/QuestionImage'
import { Trophy } from '@/components/icons'

type Player = { id: string; name: string }
type Scores = Record<string, number>
type GameState = 'lobby' | 'in_progress' | 'finished'
type ClientQuestion = {
  content: string
  options: string[]
  imageUrl?: string | null
  index?: number
  total?: number
  timeLimit?: number
  difficulty?: string
}
type RevealedAnswer = { questionIndex: number; correctAnswer: string; explanation: string | null }
// Kunci beserta soalnya: server langsung mengirim soal berikutnya setelah
// mengungkap kunci, jadi teks soalnya harus ikut disimpan.
type Reveal = RevealedAnswer & { content: string; answerText: string }

function ClosedAnswerCard({ title, reveal }: { title: string; reveal: Reveal }) {
  return (
    <section
      aria-label={title}
      className="bg-green-50 border border-green-200 rounded-xl px-4 py-3 text-left text-sm"
    >
      <h3 className="font-semibold text-green-800">{title}</h3>
      <p className="mt-1 text-gray-700">{reveal.content}</p>
      <p className="mt-1 font-semibold text-green-800">{reveal.answerText}</p>
      {reveal.explanation && <p className="mt-1 text-gray-600">{reveal.explanation}</p>}
    </section>
  )
}

export default function SpectatePage() {
  const params = useParams()
  const quizId = Array.isArray(params?.quizId) ? params.quizId[0] : (params?.quizId ?? '')
  const router = useRouter()
  const socket = useSocket()

  const [players, setPlayers] = useState<Player[]>([])
  const [scores, setScores] = useState<Scores>({})
  const [gameState, setGameState] = useState<GameState>('lobby')
  const [currentQuestion, setCurrentQuestion] = useState<ClientQuestion | null>(null)
  const [spectatorCount, setSpectatorCount] = useState(0)
  const [reveal, setReveal] = useState<Reveal | null>(null)
  const questionRef = useRef<ClientQuestion | null>(null)
  const [timePerQuestion, setTimePerQuestion] = useState(30)
  // Dibaca di handler 'new-question' (efek socket di bawah), yang hanya
  // di-pasang sekali per koneksi socket — closure-nya bisa jadi stale kalau
  // baca state langsung, jadi dibaca lewat ref yang selalu berisi nilai terbaru.
  const timePerQuestionRef = useRef(timePerQuestion)
  const [timeLeft, setTimeLeft] = useState<number | null>(null)
  const [linkCopied, setLinkCopied] = useState(false)

  const spectatorUrl = typeof window !== 'undefined' ? window.location.href : ''

  const copySpectatorLink = async () => {
    await navigator.clipboard.writeText(spectatorUrl)
    setLinkCopied(true)
    setTimeout(() => setLinkCopied(false), 2000)
  }

  useEffect(() => {
    if (!socket || !quizId) return
    socket.emit('join-spectator', { quizId })

    socket.on('update-player-list', (list: Player[]) => setPlayers(list))
    socket.on('update-scores', (s: Scores) => setScores(s))
    socket.on('quiz-started', ({ timePerQuestion: tpq }: { timePerQuestion: number }) => {
      timePerQuestionRef.current = tpq
      setTimePerQuestion(tpq)
      setGameState('in_progress')
      questionRef.current = null
      setReveal(null)
    })
    socket.on('new-question', (q: ClientQuestion) => {
      questionRef.current = q
      setCurrentQuestion(q)
      setTimeLeft(q.timeLimit ?? timePerQuestionRef.current)
    })
    socket.on('question-reveal', (revealed: RevealedAnswer) => {
      const question = questionRef.current
      if (question?.index !== revealed.questionIndex) return
      setReveal({
        ...revealed,
        content: question.content,
        answerText: question.options[Number(revealed.correctAnswer)] ?? '',
      })
    })
    socket.on('update-spectator-count', (count: number) => setSpectatorCount(count))
    socket.on('quiz-finished', (s: Scores) => {
      setScores(s)
      setGameState('finished')
    })

    return () => {
      ;[
        'update-player-list',
        'update-scores',
        'quiz-started',
        'new-question',
        'question-reveal',
        'update-spectator-count',
        'quiz-finished',
      ].forEach((e) => socket.off(e))
    }
  }, [socket, quizId])

  useEffect(() => {
    if (timeLeft === null || timeLeft <= 0) return
    const id = setTimeout(() => setTimeLeft((t) => (t !== null ? t - 1 : null)), 1000)
    return () => clearTimeout(id)
  }, [timeLeft])

  const winner =
    Object.keys(scores).length > 0
      ? Object.entries(scores).reduce((w, [id, s]) => (s > w.score ? { id, score: s } : w), {
          id: '',
          score: -1,
        })
      : null
  const winnerName = winner ? players.find((p) => p.id === winner.id)?.name : null
  // Kunci soal yang masih di layar ditandai di pilihannya; kunci soal yang sudah
  // berganti ditampilkan di kartu tersendiri.
  const revealedAnswer = reveal && reveal.questionIndex === currentQuestion?.index ? reveal : null
  const previousReveal = revealedAnswer ? null : reveal

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-2xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between pb-4 border-b border-gray-200 mb-4">
          <h1 className="text-2xl font-bold text-gray-900">
            Kuis: <span className="text-brand-600">{quizId}</span>
          </h1>
          <div className="flex items-center gap-2">
            <button
              onClick={copySpectatorLink}
              title="Salin link penonton"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-brand-600 border border-gray-200 hover:border-brand-300 bg-white rounded-lg px-2.5 py-1.5 transition-colors"
            >
              {linkCopied ? (
                <>✓ Disalin!</>
              ) : (
                <>
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="w-3.5 h-3.5"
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
                  Bagikan
                </>
              )}
            </button>
            <span className="inline-flex items-center gap-1.5 text-sm text-gray-500 bg-gray-100 px-3 py-1 rounded-full">
              <span>👁</span>
              <span>Menonton</span>
              {spectatorCount > 1 && (
                <span className="font-semibold text-gray-700">· {spectatorCount}</span>
              )}
            </span>
          </div>
        </div>

        {/* Banner penjelasan */}
        <div className="bg-blue-50 border border-blue-100 rounded-xl px-4 py-3 mb-6 text-sm text-blue-700 flex items-start gap-2">
          <span className="mt-0.5 shrink-0">ℹ️</span>
          <p>
            Kamu sedang menonton kuis ini sebagai <strong>penonton</strong>. Kamu bisa melihat soal,
            skor pemain secara real-time, dan jawaban benar setelah setiap soal — tanpa ikut
            menjawab. Bagikan halaman ini agar orang lain bisa ikut menonton.
          </p>
        </div>

        {gameState === 'lobby' && (
          <div className="space-y-6">
            <div className="bg-white border border-gray-200 rounded-2xl p-6 text-center">
              <p className="text-gray-500 text-sm">Menunggu kuis dimulai...</p>
            </div>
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
                {players.length === 0 && (
                  <li className="text-sm text-gray-400">Belum ada pemain.</li>
                )}
              </ul>
            </div>
          </div>
        )}

        {gameState === 'in_progress' && currentQuestion && (
          <div className="space-y-6">
            {previousReveal && (
              <ClosedAnswerCard title="Jawaban soal sebelumnya" reveal={previousReveal} />
            )}
            <div className="bg-white border border-gray-200 rounded-2xl p-6">
              <div className="flex items-center justify-between mb-4">
                <p className="text-lg font-semibold text-gray-900 flex-1">
                  {currentQuestion.content}
                </p>
                {timeLeft !== null && timeLeft <= 10 && !revealedAnswer && (
                  <span
                    className={`ml-4 text-2xl font-bold tabular-nums transition-colors ${timeLeft <= 5 ? 'text-red-600 animate-pulse' : 'text-orange-500'}`}
                  >
                    {timeLeft}s
                  </span>
                )}
              </div>
              <QuestionImage url={currentQuestion.imageUrl} />
              <div className="grid grid-cols-2 gap-3">
                {currentQuestion.options.map((opt, i) => {
                  const isCorrect = revealedAnswer && revealedAnswer.correctAnswer === String(i)
                  return (
                    <div
                      key={i}
                      className={`py-4 px-3 border-2 rounded-xl text-sm font-medium text-center transition-colors ${
                        isCorrect
                          ? 'border-green-500 bg-green-50 text-green-800'
                          : revealedAnswer
                            ? 'border-gray-100 bg-gray-50 text-gray-400'
                            : 'border-gray-200 text-gray-700'
                      }`}
                    >
                      {opt}
                      {isCorrect && <span className="ml-1.5">✓</span>}
                    </div>
                  )
                })}
              </div>
              {revealedAnswer?.explanation && (
                <div className="mt-4 text-sm text-gray-600 bg-blue-50 border border-blue-100 rounded-lg px-4 py-3">
                  <span className="font-semibold text-blue-700">Penjelasan: </span>
                  {revealedAnswer.explanation}
                </div>
              )}
              {!revealedAnswer && (
                <p className="mt-4 text-center text-xs text-gray-400">Pemain sedang menjawab...</p>
              )}
            </div>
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
            {reveal && <ClosedAnswerCard title="Jawaban soal terakhir" reveal={reveal} />}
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
