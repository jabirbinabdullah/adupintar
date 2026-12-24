import type { Competition } from '@prisma/client'
import StatusBadge from '@/components/StatusBadge'
import { participantName, type PublicMatch } from '@/lib/publicParticipant'
import MatchResultEditor from './MatchResultEditor'

type Props = {
  competition: Pick<Competition, 'id' | 'status' | 'format'> & { matches: PublicMatch[] }
}

const bracketLabel: Record<string, string> = {
  WINNERS: 'Winners Bracket',
  LOSERS: 'Losers Bracket',
  GRAND_FINAL: 'Grand Final',
}

// Daftar match per ronde dengan editor hasil — dipakai halaman kelola admin
// (/admin/competitions/[id]) dan ketua tim (/team/competitions/[id]).
export default function MatchList({ competition }: Props) {
  const isDoubleElimination = competition.format === 'DOUBLE_ELIMINATION'

  // Kelompokkan match per (bracket, round) — penting untuk double elimination karena
  // nomor ronde winners/losers/grand final tidak unik lintas bracket.
  const groupKey = (m: (typeof competition.matches)[number]) => `${m.bracket}:${m.round}`
  const matchesByGroup = competition.matches.reduce<Record<string, typeof competition.matches>>(
    (acc, m) => {
      const key = groupKey(m)
      if (!acc[key]) acc[key] = []
      acc[key].push(m)
      return acc
    },
    {}
  )
  const groups = Object.keys(matchesByGroup).sort((a, b) => {
    const [bracketA, roundA] = a.split(':')
    const [bracketB, roundB] = b.split(':')
    if (bracketA !== bracketB) {
      const order = ['WINNERS', 'LOSERS', 'GRAND_FINAL']
      return order.indexOf(bracketA) - order.indexOf(bracketB)
    }
    return Number(roundA) - Number(roundB)
  })

  return groups.length === 0 ? (
    <div className="bg-white border border-gray-200 rounded-xl px-4 py-8 text-center">
      <p className="text-sm text-gray-400">
        {competition.status === 'PENDING'
          ? 'Kompetisi belum dimulai. Match akan dibuat otomatis saat kompetisi dimulai.'
          : 'Belum ada match.'}
      </p>
    </div>
  ) : (
    <div className="space-y-6">
      {groups.map((key) => {
        const [bracket, round] = key.split(':')
        return (
          <div key={key}>
            <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
              {bracket === 'GRAND_FINAL'
                ? round === '2'
                  ? 'Grand Final (Reset)'
                  : 'Grand Final'
                : `${competition.format === 'SINGLE_ELIMINATION' ? 'Babak' : 'Ronde'} ${round}${isDoubleElimination ? ` — ${bracketLabel[bracket]}` : ''}`}
            </h3>
            <div className="space-y-2">
              {matchesByGroup[key].map((match) => {
                const p1Name = participantName(match.participant1, 'BYE')
                const p2Name = participantName(match.participant2, 'BYE')
                return (
                  <div
                    key={match.id}
                    className="bg-white border border-gray-200 rounded-xl px-4 py-3 space-y-2"
                  >
                    <div className="flex items-center gap-3 flex-wrap">
                      {/* Status badge */}
                      <StatusBadge status={match.status} className="flex-shrink-0" />

                      {/* Peserta & Skor */}
                      <div className="flex-1 flex items-center gap-2 min-w-0">
                        <span
                          className={`text-sm font-medium truncate ${match.winnerId === match.participant1?.id ? 'text-green-700' : 'text-gray-800'}`}
                        >
                          {p1Name}
                        </span>
                        <span className="text-xs text-gray-400 flex-shrink-0">
                          {match.status === 'FINISHED'
                            ? `${match.score1 ?? 0} – ${match.score2 ?? 0}`
                            : 'vs'}
                        </span>
                        <span
                          className={`text-sm font-medium truncate ${match.winnerId === match.participant2?.id ? 'text-green-700' : 'text-gray-800'}`}
                        >
                          {p2Name}
                        </span>
                      </div>

                      {/* Aksi — tampilkan saat kompetisi IN_PROGRESS atau untuk koreksi saat FINISHED */}
                      {(competition.status === 'IN_PROGRESS' || match.status === 'FINISHED') && (
                        <MatchResultEditor
                          match={{
                            id: match.id,
                            round: match.round,
                            status: match.status,
                            score1: match.score1,
                            score2: match.score2,
                            winnerId: match.winnerId,
                            scheduledAt: match.scheduledAt?.toISOString() ?? null,
                            participant1: match.participant1,
                            participant2: match.participant2,
                          }}
                          competitionId={competition.id}
                          format={competition.format}
                        />
                      )}
                    </div>

                    {/* Jadwal match */}
                    {match.scheduledAt && (
                      <p className="text-xs text-blue-600 flex items-center gap-1">
                        📅{' '}
                        {match.scheduledAt.toLocaleString('id-ID', {
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
