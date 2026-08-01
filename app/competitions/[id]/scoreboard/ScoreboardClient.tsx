'use client'

import { useEffect, useState, useCallback } from 'react'
import { io } from 'socket.io-client'

type Participant = {
  user: { name: string; avatarUrl?: string | null } | null
  team: { name: string } | null
}
type Match = {
  id: string
  round: number
  status: string
  score1: number | null
  score2: number | null
  winnerId: string | null
  participant1: Participant | null
  participant2: Participant | null
  winner: Participant | null
}
type Standing = {
  id: string
  played: number
  wins: number
  draws: number
  losses: number
  points: number
  registration: Participant
}

const pName = (p: Participant | null) => p?.user?.name ?? p?.team?.name ?? 'TBD'

const statusBg: Record<string, string> = {
  PENDING: 'bg-gray-100 text-gray-400',
  IN_PROGRESS: 'bg-green-100 text-green-700 animate-pulse',
  FINISHED: 'bg-blue-100 text-blue-700',
}

export default function ScoreboardClient({
  competitionId,
  competitionName,
  format,
  initialMatches,
  initialStandings,
}: {
  competitionId: string
  competitionName: string
  format: string
  initialMatches: Match[]
  initialStandings: Standing[]
}) {
  const [matches, setMatches] = useState<Match[]>(initialMatches)
  const [standings, setStandings] = useState<Standing[]>(initialStandings)
  const [live, setLive] = useState(false)
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null)
  const [announcement, setAnnouncement] = useState<string | null>(null)

  const refreshStandings = useCallback(async () => {
    const res = await fetch(`/api/competitions/${competitionId}/standings`)
    if (res.ok) {
      const { data } = await res.json()
      setStandings(data)
    }
  }, [competitionId])

  useEffect(() => {
    const socket = io({ path: '/api/socket', transports: ['websocket', 'polling'] })

    socket.on('connect', () => setLive(true))
    socket.on('disconnect', () => setLive(false))

    socket.emit('join-comp', competitionId)

    socket.on('match-updated', (updated: Match) => {
      setMatches((prev) =>
        prev.some((m) => m.id === updated.id)
          ? prev.map((m) => (m.id === updated.id ? updated : m))
          : [...prev, updated]
      )
      setLastUpdate(new Date())
      if (updated.status === 'FINISHED' && format === 'ROUND_ROBIN') {
        refreshStandings()
      }
    })

    socket.on('broadcast', ({ message }: { message: string }) => {
      setAnnouncement(message)
      setTimeout(() => setAnnouncement(null), 10000)
    })

    return () => {
      socket.emit('leave-comp', competitionId)
      socket.disconnect()
    }
  }, [competitionId, format, refreshStandings])

  // Kelompokkan match per round
  const rounds = matches.reduce<Record<number, Match[]>>((acc, m) => {
    ;(acc[m.round] = acc[m.round] ?? []).push(m)
    return acc
  }, {})
  const roundKeys = Object.keys(rounds)
    .map(Number)
    .sort((a, b) => a - b)

  // Babak aktif (ada match IN_PROGRESS atau round terbesar)
  const activeRound =
    roundKeys.find((r) => rounds[r].some((m) => m.status === 'IN_PROGRESS')) ??
    roundKeys[roundKeys.length - 1]

  return (
    <div className="min-h-screen bg-gray-950 text-white flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between px-8 py-5 border-b border-gray-800">
        <div>
          <p className="text-xs text-gray-500 uppercase tracking-widest mb-1">Live Scoreboard</p>
          <h1 className="text-2xl font-bold text-white">{competitionName}</h1>
        </div>
        <div className="flex items-center gap-4">
          {lastUpdate && (
            <span className="text-xs text-gray-500">
              Diperbarui {lastUpdate.toLocaleTimeString('id-ID')}
            </span>
          )}
          <span
            className={`flex items-center gap-1.5 text-xs font-medium px-3 py-1 rounded-full ${live ? 'bg-green-900 text-green-400' : 'bg-gray-800 text-gray-500'}`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${live ? 'bg-green-400 animate-pulse' : 'bg-gray-500'}`}
            />
            {live ? 'LIVE' : 'Terputus'}
          </span>
        </div>
      </header>

      {/* Banner Pengumuman */}
      {announcement && (
        <div className="bg-purple-900 border-b border-purple-700 px-8 py-3 flex items-center gap-3 animate-in slide-in-from-top">
          <span className="text-lg">📢</span>
          <p className="text-purple-100 font-medium">{announcement}</p>
        </div>
      )}

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-0">
        {/* Kolom kiri — Klasemen (Round Robin) */}
        {format === 'ROUND_ROBIN' && (
          <div className="lg:col-span-1 border-r border-gray-800 p-6">
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-4">
              Klasemen
            </h2>
            <div className="space-y-2">
              {[...standings]
                .sort((a, b) => b.points - a.points)
                .map((s, idx) => (
                  <div
                    key={s.id}
                    className={`flex items-center gap-3 px-4 py-3 rounded-xl ${idx === 0 ? 'bg-yellow-900/40 border border-yellow-700/40' : 'bg-gray-900'}`}
                  >
                    <span
                      className={`text-lg font-black w-7 text-center ${idx === 0 ? 'text-yellow-400' : 'text-gray-500'}`}
                    >
                      {idx + 1}
                    </span>
                    <span className="flex-1 font-semibold text-white truncate">
                      {pName(s.registration)}
                    </span>
                    <div className="flex gap-3 text-sm text-gray-400">
                      <span title="Main">{s.played}M</span>
                      <span title="Menang" className="text-green-400">
                        {s.wins}W
                      </span>
                      <span title="Seri">{s.draws}D</span>
                      <span title="Kalah" className="text-red-400">
                        {s.losses}L
                      </span>
                    </div>
                    <span className="text-xl font-black text-white w-8 text-right">{s.points}</span>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* Kolom kanan — Match aktif */}
        <div className={`p-6 ${format === 'ROUND_ROBIN' ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
          {/* Tab babak */}
          {roundKeys.length > 1 && (
            <div className="flex gap-2 mb-5 flex-wrap">
              {roundKeys.map((r) => {
                const hasLive = rounds[r].some((m) => m.status === 'IN_PROGRESS')
                return (
                  <span
                    key={r}
                    className={`text-xs font-semibold px-3 py-1 rounded-full ${
                      r === activeRound ? 'bg-white text-gray-900' : 'bg-gray-800 text-gray-400'
                    } ${hasLive ? 'ring-2 ring-green-500' : ''}`}
                  >
                    {format === 'SINGLE_ELIMINATION' ? `Babak ${r}` : `Ronde ${r}`}
                    {hasLive && <span className="ml-1 text-green-400">●</span>}
                  </span>
                )
              })}
            </div>
          )}

          {activeRound !== undefined && (
            <div className="space-y-3">
              <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-4">
                {format === 'SINGLE_ELIMINATION' ? `Babak ${activeRound}` : `Ronde ${activeRound}`}
              </h2>
              {(rounds[activeRound] ?? []).map((m) => {
                const p1Win =
                  m.winnerId === m.participant1?.user?.name || m.winnerId
                    ? m.winner && pName(m.winner) === pName(m.participant1)
                    : false
                const p2Win = m.winnerId
                  ? m.winner && pName(m.winner) === pName(m.participant2)
                  : false

                return (
                  <div
                    key={m.id}
                    className={`bg-gray-900 rounded-2xl px-6 py-4 flex items-center gap-4 ${
                      m.status === 'IN_PROGRESS' ? 'ring-1 ring-green-600' : ''
                    }`}
                  >
                    {/* P1 */}
                    <div className="flex-1 text-right">
                      <p
                        className={`text-lg font-bold truncate ${m.winnerId && pName(m.winner) === pName(m.participant1) ? 'text-yellow-300' : 'text-white'}`}
                      >
                        {pName(m.participant1)}
                      </p>
                    </div>

                    {/* Skor */}
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {m.status === 'FINISHED' || m.status === 'IN_PROGRESS' ? (
                        <>
                          <span className="text-3xl font-black text-white tabular-nums w-10 text-center">
                            {m.score1 ?? 0}
                          </span>
                          <span className="text-gray-600 font-light">—</span>
                          <span className="text-3xl font-black text-white tabular-nums w-10 text-center">
                            {m.score2 ?? 0}
                          </span>
                        </>
                      ) : (
                        <span className="text-gray-600 font-light px-4">VS</span>
                      )}
                    </div>

                    {/* P2 */}
                    <div className="flex-1 text-left">
                      <p
                        className={`text-lg font-bold truncate ${m.winnerId && pName(m.winner) === pName(m.participant2) ? 'text-yellow-300' : 'text-white'}`}
                      >
                        {pName(m.participant2)}
                      </p>
                    </div>

                    {/* Status */}
                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-full flex-shrink-0 ${statusBg[m.status]}`}
                    >
                      {m.status === 'IN_PROGRESS'
                        ? '● LIVE'
                        : m.status === 'FINISHED'
                          ? 'Selesai'
                          : 'Menunggu'}
                    </span>
                  </div>
                )
              })}
            </div>
          )}

          {roundKeys.length === 0 && (
            <div className="flex flex-col items-center justify-center h-64 text-gray-600">
              <span className="text-5xl mb-4">🏆</span>
              <p className="text-lg">Menunggu kompetisi dimulai...</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
