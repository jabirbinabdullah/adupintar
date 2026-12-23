'use client'

import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import useSocket from '@/hooks/useSocket'
import QuestionImage from '@/components/QuestionImage'

type Player = { id: string; name: string }
type Scores = Record<string, number>
type GameState = 'lobby' | 'in_progress' | 'finished'
type CurrentQuestion = { content: string; imageUrl?: string | null; index: number; total: number }

export default function LiveHostRunner({ assessmentId }: { assessmentId: string }) {
  const { data: session } = useSession()
  const socket = useSocket()

  const [joined, setJoined] = useState(false)
  const [error, setError] = useState('')
  const [players, setPlayers] = useState<Player[]>([])
  const [scores, setScores] = useState<Scores>({})
  const [gameState, setGameState] = useState<GameState>('lobby')
  const [currentQuestion, setCurrentQuestion] = useState<CurrentQuestion | null>(null)
  const [participantCount, setParticipantCount] = useState(0)

  useEffect(() => {
    if (!socket || !session?.user) return

    socket.emit('join-spectator', {
      quizId: assessmentId,
      name: session.user.name ?? 'Admin',
      assessmentId,
    })

    socket.on('quiz-error', (msg: string) => setError(msg))
    socket.on('update-player-list', (list: Player[]) => {
      setJoined(true)
      setPlayers(list)
    })
    socket.on('update-scores', (s: Scores) => setScores(s))
    socket.on('quiz-started', () => setGameState('in_progress'))
    socket.on('new-question', (q: CurrentQuestion) => {
      setCurrentQuestion(q)
    })
    socket.on('quiz-finished', (payload: { participantCount: number }) => {
      setParticipantCount(payload.participantCount)
      setGameState('finished')
    })

    return () => {
      ;[
        'quiz-error',
        'update-player-list',
        'update-scores',
        'quiz-started',
        'new-question',
        'quiz-finished',
      ].forEach((e) => socket.off(e))
    }
  }, [socket, session, assessmentId])

  const handleStart = () => socket && socket.emit('start-quiz', assessmentId)
  const handleNext = () => socket && socket.emit('next-question', assessmentId)

  const answeredCount = Object.keys(scores).length

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700 max-w-lg">
        {error}
      </div>
    )
  }

  if (!joined) {
    return <p className="text-sm text-gray-400">Menghubungkan…</p>
  }

  return (
    <div className="space-y-6 max-w-lg">
      {gameState === 'lobby' && (
        <>
          <div className="bg-white border border-gray-200 rounded-2xl p-5">
            <h3 className="font-semibold text-gray-700 mb-3">Siswa Bergabung ({players.length})</h3>
            <ul className="space-y-1.5">
              {players.map((p) => (
                <li key={p.id} className="text-sm text-gray-800">
                  {p.name}
                </li>
              ))}
              {players.length === 0 && (
                <li className="text-sm text-gray-400">
                  Belum ada siswa. Bagikan link ujian ke kelas target.
                </li>
              )}
            </ul>
          </div>
          <button
            onClick={handleStart}
            disabled={players.length === 0}
            className="w-full px-6 py-3 bg-green-600 hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-xl transition-colors"
          >
            Mulai Sesi Live
          </button>
        </>
      )}

      {gameState === 'in_progress' && currentQuestion && (
        <>
          <div className="bg-white border border-gray-200 rounded-2xl p-6">
            <p className="text-xs text-gray-400 mb-2">
              Soal {currentQuestion.index + 1} / {currentQuestion.total}
            </p>
            <p className="text-lg font-semibold text-gray-900">{currentQuestion.content}</p>
            <QuestionImage url={currentQuestion.imageUrl} />
          </div>
          <div className="bg-white border border-gray-200 rounded-2xl p-5">
            <h3 className="font-semibold text-gray-700 mb-3">
              Sudah menjawab benar ({answeredCount} / {players.length})
            </h3>
            <p className="text-xs text-gray-400">
              Skor real-time cuma untukmu — siswa tidak melihat ini selama sesi berjalan.
            </p>
          </div>
          <button
            onClick={handleNext}
            className="w-full px-6 py-3 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-xl transition-colors"
          >
            Soal Berikutnya →
          </button>
        </>
      )}

      {gameState === 'finished' && (
        <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center space-y-3">
          <p className="text-xl font-bold text-gray-900">Sesi Selesai!</p>
          <p className="text-sm text-gray-600">{participantCount} siswa sudah dinilai.</p>
          <Link
            href={`/admin/assessments/${assessmentId}/rekap`}
            className="inline-block px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-lg transition-colors"
          >
            Lihat Rekap Nilai →
          </Link>
        </div>
      )}
    </div>
  )
}
