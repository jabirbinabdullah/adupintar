'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

type Participant = {
  id: string
  user: { name: string } | null
  team: { name: string } | null
}

type Match = {
  id: string
  round: number
  status: string
  score1: number | null
  score2: number | null
  winnerId: string | null
  scheduledAt: string | null
  participant1: Participant | null
  participant2: Participant | null
}

type Props = {
  match: Match
  competitionId: string
  format: string
}

type Mode = 'idle' | 'schedule' | 'result' | 'override'

// Format gugur (single/double elimination) mewajibkan pemenang — tidak ada hasil seri.
// ROUND_ROBIN & SWISS membolehkan seri (winnerId dikosongkan).
const requiresWinner = (format: string) =>
  format === 'SINGLE_ELIMINATION' || format === 'DOUBLE_ELIMINATION'

function pName(p: Participant | null): string {
  if (!p) return 'BYE'
  return p.user?.name ?? p.team?.name ?? '?'
}

function toDatetimeLocal(iso: string | null): string {
  if (!iso) return ''
  // "2026-06-15T09:00" format untuk input datetime-local
  return new Date(iso).toISOString().slice(0, 16)
}

export default function MatchResultEditor({ match, competitionId, format }: Props) {
  const router = useRouter()
  const [mode, setMode] = useState<Mode>('idle')
  const [score1, setScore1] = useState(match.score1 ?? 0)
  const [score2, setScore2] = useState(match.score2 ?? 0)
  const [winnerId, setWinnerId] = useState<string>(match.winnerId ?? '')
  const [scheduledAt, setScheduledAt] = useState(toDatetimeLocal(match.scheduledAt))
  const [loading, setLoading] = useState(false)

  const p1 = pName(match.participant1)
  const p2 = pName(match.participant2)

  async function callApi(body: Record<string, unknown>) {
    setLoading(true)
    const res = await fetch(`/api/competitions/${competitionId}/matches/${match.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    setLoading(false)
    if (res.ok) {
      setMode('idle')
      router.refresh()
    } else {
      const data = await res.json()
      alert(data.error || 'Gagal menyimpan')
    }
  }

  const handleSchedule = () => callApi({ scheduledAt: scheduledAt || null })

  const handleFinish = (force = false) =>
    callApi({
      status: 'FINISHED',
      score1,
      score2,
      winnerId: winnerId || null,
      ...(force ? { force: true } : {}),
    })

  // ── Tampilan match FINISHED ─────────────────────────────────────────────
  if (match.status === 'FINISHED' && mode === 'idle') {
    return (
      <button
        onClick={() => {
          setScore1(match.score1 ?? 0)
          setScore2(match.score2 ?? 0)
          setWinnerId(match.winnerId ?? '')
          setMode('override')
        }}
        className="text-xs font-medium px-2.5 py-1 rounded-lg bg-gray-100 text-gray-500 hover:bg-yellow-100 hover:text-yellow-700 transition-colors"
      >
        Koreksi Hasil
      </button>
    )
  }

  // ── Form override ───────────────────────────────────────────────────────
  if (mode === 'override') {
    return (
      <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4 shadow-sm space-y-3 min-w-[280px]">
        <p className="text-xs font-semibold text-yellow-700">
          ⚠️ Koreksi Hasil — {p1} vs {p2}
        </p>
        <p className="text-xs text-yellow-600">
          Standing klasemen akan dibalikkan dan dihitung ulang.
        </p>
        <ScoreWinnerFields
          p1={p1}
          p2={p2}
          participant1={match.participant1}
          participant2={match.participant2}
          score1={score1}
          score2={score2}
          winnerId={winnerId}
          format={format}
          onScore1={setScore1}
          onScore2={setScore2}
          onWinner={setWinnerId}
        />
        <div className="flex gap-2 pt-1">
          <button
            onClick={() => handleFinish(true)}
            disabled={loading || (requiresWinner(format) && !winnerId)}
            className="flex-1 py-1.5 bg-yellow-600 hover:bg-yellow-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors"
          >
            {loading ? '...' : 'Simpan Koreksi'}
          </button>
          <button
            onClick={() => setMode('idle')}
            className="px-3 py-1.5 bg-white border border-gray-200 text-gray-600 text-xs rounded-lg hover:bg-gray-50 transition-colors"
          >
            Batal
          </button>
        </div>
      </div>
    )
  }

  // ── Idle state untuk match belum selesai ────────────────────────────────
  if (mode === 'idle') {
    return (
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={() => setMode('result')}
          className="text-xs font-medium px-2.5 py-1 rounded-lg bg-orange-50 text-orange-700 hover:bg-orange-100 transition-colors"
        >
          Input Hasil
        </button>
        <button
          onClick={() => setMode('schedule')}
          className="text-xs font-medium px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors"
        >
          {match.scheduledAt ? '📅 Ubah Jadwal' : '📅 Set Jadwal'}
        </button>
      </div>
    )
  }

  // ── Form jadwal ─────────────────────────────────────────────────────────
  if (mode === 'schedule') {
    return (
      <div className="bg-white border border-blue-200 rounded-xl p-4 shadow-sm space-y-3 min-w-[260px]">
        <p className="text-xs font-semibold text-blue-700">📅 Jadwalkan Match</p>
        <p className="text-xs text-gray-500">
          {p1} vs {p2}
        </p>
        <div>
          <label className="text-xs text-gray-500">Tanggal &amp; Jam</label>
          <input
            type="datetime-local"
            value={scheduledAt}
            onChange={(e) => setScheduledAt(e.target.value)}
            className="w-full mt-0.5 px-2 py-1.5 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <div className="flex gap-2 pt-1">
          <button
            onClick={handleSchedule}
            disabled={loading}
            className="flex-1 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors"
          >
            {loading ? '...' : 'Simpan & Kirim Notifikasi'}
          </button>
          <button
            onClick={() => setMode('idle')}
            className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-600 text-xs rounded-lg transition-colors"
          >
            Batal
          </button>
        </div>
      </div>
    )
  }

  // ── Form input hasil ────────────────────────────────────────────────────
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm space-y-3 min-w-[280px]">
      <p className="text-xs font-semibold text-gray-600">
        {p1} vs {p2}
      </p>
      <ScoreWinnerFields
        p1={p1}
        p2={p2}
        participant1={match.participant1}
        participant2={match.participant2}
        score1={score1}
        score2={score2}
        winnerId={winnerId}
        format={format}
        onScore1={setScore1}
        onScore2={setScore2}
        onWinner={setWinnerId}
      />
      <div className="flex gap-2 pt-1">
        <button
          onClick={() => handleFinish(false)}
          disabled={loading || (requiresWinner(format) && !winnerId)}
          className="flex-1 py-1.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors"
        >
          {loading ? '...' : 'Selesaikan Match'}
        </button>
        <button
          onClick={() => setMode('idle')}
          className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-600 text-xs rounded-lg transition-colors"
        >
          Batal
        </button>
      </div>
    </div>
  )
}

// ── Sub-komponen reusable untuk input skor + pemenang ─────────────────────
function ScoreWinnerFields({
  p1,
  p2,
  participant1,
  participant2,
  score1,
  score2,
  winnerId,
  format,
  onScore1,
  onScore2,
  onWinner,
}: {
  p1: string
  p2: string
  participant1: Participant | null
  participant2: Participant | null
  score1: number
  score2: number
  winnerId: string
  format: string
  onScore1: (v: number) => void
  onScore2: (v: number) => void
  onWinner: (v: string) => void
}) {
  return (
    <>
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <label className="text-xs text-gray-500">{p1}</label>
          <input
            type="number"
            min={0}
            value={score1}
            onChange={(e) => onScore1(Number(e.target.value))}
            className="w-full mt-0.5 px-2 py-1.5 border border-gray-300 rounded-lg text-sm text-center"
          />
        </div>
        <span className="text-gray-400 text-sm mt-4">vs</span>
        <div className="flex-1">
          <label className="text-xs text-gray-500">{p2}</label>
          <input
            type="number"
            min={0}
            value={score2}
            onChange={(e) => onScore2(Number(e.target.value))}
            className="w-full mt-0.5 px-2 py-1.5 border border-gray-300 rounded-lg text-sm text-center"
          />
        </div>
      </div>

      <div>
        <label className="text-xs text-gray-500">
          {requiresWinner(format) ? 'Pemenang (wajib)' : 'Pemenang (kosongkan jika seri)'}
        </label>
        <select
          value={winnerId}
          onChange={(e) => onWinner(e.target.value)}
          className="w-full mt-0.5 px-2 py-1.5 border border-gray-300 rounded-lg text-sm bg-white"
        >
          {!requiresWinner(format) && <option value="">Seri</option>}
          {requiresWinner(format) && <option value="">-- Pilih Pemenang --</option>}
          {participant1 && <option value={participant1.id}>{p1}</option>}
          {participant2 && <option value={participant2.id}>{p2}</option>}
        </select>
      </div>
    </>
  )
}
