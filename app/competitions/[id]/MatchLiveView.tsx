'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { io } from 'socket.io-client'
import Avatar from '@/components/Avatar'
import StatusBadge from '@/components/StatusBadge'
import { participantName as getName } from '@/lib/publicParticipant'
import type { PublicMatch, PublicRegistration, PublicStanding } from '@/lib/publicParticipant'

const getAvatar = (p: PublicRegistration | null) => p?.user?.avatarUrl ?? p?.team?.avatarUrl ?? null

const statusLabel: Record<string, string> = {
  PENDING: 'Menunggu',
  IN_PROGRESS: 'Sedang Berlangsung',
  FINISHED: 'Selesai',
}

// Format gugur (single/double elimination) mewajibkan pemenang dipilih manual — tidak ada
// hasil seri. ROUND_ROBIN & SWISS membolehkan seri, pemenang diturunkan otomatis dari skor.
const requiresManualWinner = (format: string) =>
  format === 'SINGLE_ELIMINATION' || format === 'DOUBLE_ELIMINATION'

// ── MatchCard ─────────────────────────────────────────────────────────────────

function MatchCard({
  match,
  canManage,
  format,
  competitionType,
  competitionId,
  onUpdated,
}: {
  match: PublicMatch
  canManage: boolean
  format: string
  competitionType: string
  competitionId: string
  onUpdated: (updated: PublicMatch) => void
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [score1, setScore1] = useState(match.score1 ?? 0)
  const [score2, setScore2] = useState(match.score2 ?? 0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const isQuiz = competitionType === 'QUIZ'
  const canEdit = canManage && match.status !== 'FINISHED'
  const p1Name = getName(match.participant1)
  const p2Name = getName(match.participant2)

  const sendUpdate = async (payload: Record<string, unknown>) => {
    setSaving(true)
    setError('')
    const res = await fetch(`/api/competitions/${competitionId}/matches/${match.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    setSaving(false)
    const data = await res.json()
    if (!res.ok) {
      setError(data.error ?? 'Gagal menyimpan')
      return
    }
    onUpdated(data.data)
    setOpen(false)
  }

  const handleStart = () => sendUpdate({ status: 'IN_PROGRESS', score1: 0, score2: 0 })

  const handleFinishElimination = (winnerId: string) =>
    sendUpdate({ status: 'FINISHED', score1, score2, winnerId })

  const handleFinishRoundRobin = () => {
    const winnerId =
      score1 > score2 ? match.participant1Id : score2 > score1 ? match.participant2Id : null
    sendUpdate({ status: 'FINISHED', score1, score2, winnerId })
  }

  return (
    <div className="bg-white border border-gray-200 rounded-lg px-4 py-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium text-gray-800">
          <Avatar name={p1Name} url={getAvatar(match.participant1)} size={24} />
          <span>{p1Name}</span>
          {match.status !== 'PENDING' && (
            <span className="text-base font-bold text-gray-700 tabular-nums mx-1">
              {match.score1 ?? 0} — {match.score2 ?? 0}
            </span>
          )}
          {match.status === 'PENDING' && <span className="text-gray-400 text-xs mx-1">vs</span>}
          <span>{p2Name}</span>
          <Avatar name={p2Name} url={getAvatar(match.participant2)} size={24} />
        </div>

        <div className="flex items-center gap-2">
          {match.winnerId && (
            <span className="text-xs text-green-700 font-semibold">
              Menang: {getName(match.winner)}
            </span>
          )}
          {!match.winnerId && match.status === 'FINISHED' && (
            <span className="text-xs text-gray-500 font-medium">Seri</span>
          )}
          <StatusBadge
            status={match.status}
            label={statusLabel[match.status]}
            className="font-medium"
          />
          {canEdit && (
            <button
              onClick={() => setOpen((v) => !v)}
              className="text-xs px-2 py-1 border border-gray-300 rounded hover:bg-gray-50 text-gray-600"
            >
              {open ? 'Tutup' : 'Input Hasil'}
            </button>
          )}
        </div>
      </div>

      {open && canEdit && (
        <div className="mt-3 pt-3 border-t border-gray-100">
          {error && <p className="text-xs text-red-600 mb-2">{error}</p>}

          {match.status === 'PENDING' && !isQuiz && (
            <button
              onClick={handleStart}
              disabled={saving}
              className="text-sm px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg mr-2"
            >
              Mulai Pertandingan
            </button>
          )}

          {match.status === 'PENDING' && isQuiz && (
            <button
              onClick={async () => {
                await sendUpdate({ status: 'IN_PROGRESS', score1: 0, score2: 0 })
                router.push(`/quiz/${match.id}?matchId=${match.id}&competitionId=${competitionId}`)
              }}
              disabled={saving}
              className="text-sm px-3 py-1.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white rounded-lg"
            >
              Mulai Kuis
            </button>
          )}

          {match.status === 'IN_PROGRESS' && isQuiz && (
            <div className="flex items-center gap-2">
              <button
                onClick={() =>
                  router.push(
                    `/quiz/${match.id}?matchId=${match.id}&competitionId=${competitionId}`
                  )
                }
                className="text-sm px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg"
              >
                Gabung Kuis
              </button>
              <button
                onClick={() => router.push(`/quiz/${match.id}/spectate`)}
                className="text-sm px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg flex items-center gap-1"
              >
                <span>👁</span> Tonton Live
              </button>
            </div>
          )}

          {match.status === 'IN_PROGRESS' && (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="flex flex-col items-center">
                  <label className="text-xs text-gray-500 mb-1">{p1Name}</label>
                  <input
                    type="number"
                    min={0}
                    value={score1}
                    onChange={(e) => setScore1(Number(e.target.value))}
                    className="w-16 text-center border border-gray-300 rounded px-2 py-1 text-sm"
                  />
                </div>
                <span className="text-gray-400 text-sm mt-4">—</span>
                <div className="flex flex-col items-center">
                  <label className="text-xs text-gray-500 mb-1">{p2Name}</label>
                  <input
                    type="number"
                    min={0}
                    value={score2}
                    onChange={(e) => setScore2(Number(e.target.value))}
                    className="w-16 text-center border border-gray-300 rounded px-2 py-1 text-sm"
                  />
                </div>
              </div>

              {requiresManualWinner(format) && (
                <div className="flex gap-2">
                  <button
                    onClick={() => handleFinishElimination(match.participant1Id!)}
                    disabled={saving || !match.participant1Id}
                    className="text-sm px-3 py-1.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-lg"
                  >
                    {saving ? 'Menyimpan...' : `${p1Name} Menang`}
                  </button>
                  <button
                    onClick={() => handleFinishElimination(match.participant2Id!)}
                    disabled={saving || !match.participant2Id}
                    className="text-sm px-3 py-1.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-lg"
                  >
                    {saving ? '...' : `${p2Name} Menang`}
                  </button>
                </div>
              )}

              {!requiresManualWinner(format) && (
                <button
                  onClick={handleFinishRoundRobin}
                  disabled={saving}
                  className="text-sm px-3 py-1.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-lg"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Hasil'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Leaderboard (live) ────────────────────────────────────────────────────────

function LeagueTable({ standings }: { standings: PublicStanding[] }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-gray-500 uppercase text-xs">
          <tr>
            {['Tim/Peserta', 'Main', 'M', 'S', 'K', 'Poin'].map((h) => (
              <th key={h} className="px-4 py-2 text-left">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {[...standings]
            .sort((a, b) => b.points - a.points)
            .map((s) => (
              <tr key={s.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-medium text-gray-800">{getName(s.registration)}</td>
                <td className="px-4 py-3 text-gray-600">{s.played}</td>
                <td className="px-4 py-3 text-green-600 font-medium">{s.wins}</td>
                <td className="px-4 py-3 text-gray-500">{s.draws}</td>
                <td className="px-4 py-3 text-red-500">{s.losses}</td>
                <td className="px-4 py-3 font-bold text-brand-600">{s.points}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  )
}

// ── MatchLiveView (main export) ───────────────────────────────────────────────

export default function MatchLiveView({
  competitionId,
  canManage,
  format,
  competitionType,
  initialMatches,
  initialStandings,
}: {
  competitionId: string
  canManage: boolean
  format: string
  competitionType: string
  initialMatches: PublicMatch[]
  initialStandings: PublicStanding[]
}) {
  const [matches, setMatches] = useState<PublicMatch[]>(initialMatches)
  const [standings, setStandings] = useState<PublicStanding[]>(initialStandings)

  // Sambungkan ke socket dan join room kompetisi
  useEffect(() => {
    const socket = io({ path: '/api/socket' })

    socket.emit('join-comp', competitionId)

    socket.on('match-updated', (updated: PublicMatch) => {
      setMatches((prev) =>
        prev.some((m) => m.id === updated.id)
          ? prev.map((m) => (m.id === updated.id ? updated : m))
          : [...prev, updated]
      )
    })

    // Refresh standings dari server setelah match selesai (agar akurat)
    socket.on('match-updated', async (updated: PublicMatch) => {
      if (updated.status === 'FINISHED' && (format === 'ROUND_ROBIN' || format === 'SWISS')) {
        const res = await fetch(`/api/competitions/${competitionId}/standings`)
        if (res.ok) {
          const { data } = await res.json()
          setStandings(data)
        }
      }
    })

    return () => {
      socket.emit('leave-comp', competitionId)
      socket.disconnect()
    }
  }, [competitionId, format])

  const handleMatchUpdated = (updated: PublicMatch) => {
    setMatches((prev) => prev.map((m) => (m.id === updated.id ? updated : m)))
  }

  // Kelompokkan match per (bracket, babak) — nomor babak tidak unik lintas bracket
  // di double elimination (winners/losers/grand final bisa sama-sama babak 1).
  const bracketOrder = ['WINNERS', 'LOSERS', 'GRAND_FINAL']
  const rounds = matches.reduce(
    (acc, m) => {
      const key = `${m.bracket}:${m.round}`
      ;(acc[key] = acc[key] ?? []).push(m)
      return acc
    },
    {} as Record<string, PublicMatch[]>
  )
  const roundKeys = Object.keys(rounds).sort((a, b) => {
    const [bracketA, roundA] = a.split(':')
    const [bracketB, roundB] = b.split(':')
    if (bracketA !== bracketB)
      return bracketOrder.indexOf(bracketA) - bracketOrder.indexOf(bracketB)
    return Number(roundA) - Number(roundB)
  })
  const roundLabel = (key: string) => {
    const [bracket, round] = key.split(':')
    if (bracket === 'GRAND_FINAL') return round === '2' ? 'Grand Final (Reset)' : 'Grand Final'
    return format === 'DOUBLE_ELIMINATION'
      ? `Babak ${round} — ${bracket === 'WINNERS' ? 'Winners' : 'Losers'}`
      : `Babak ${round}`
  }

  return (
    <div className="space-y-6">
      {(format === 'ROUND_ROBIN' || format === 'SWISS') && standings.length > 0 && (
        <div>
          <h2 className="font-semibold text-gray-800 mb-3">Klasemen</h2>
          <LeagueTable standings={standings} />
        </div>
      )}

      <div>
        <h2 className="font-semibold text-gray-800 mb-3">
          {format === 'SINGLE_ELIMINATION' ? 'Bagan Pertandingan' : 'Pertandingan'}
        </h2>
        <div className="space-y-6">
          {roundKeys.map((key) => (
            <div key={key}>
              <h4 className="text-sm font-semibold text-gray-500 uppercase mb-2">
                {roundLabel(key)}
              </h4>
              <div className="space-y-2">
                {rounds[key].map((m) => (
                  <MatchCard
                    key={m.id}
                    match={m}
                    canManage={canManage}
                    format={format}
                    competitionType={competitionType}
                    competitionId={competitionId}
                    onUpdated={handleMatchUpdated}
                  />
                ))}
              </div>
            </div>
          ))}
          {Object.keys(rounds).length === 0 && (
            <p className="text-sm text-gray-400">Belum ada pertandingan.</p>
          )}
        </div>
      </div>
    </div>
  )
}
