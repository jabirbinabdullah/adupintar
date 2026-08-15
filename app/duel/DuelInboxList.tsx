'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import type { getDuelInboxForUser } from '@/lib/duel'
import StatusBadge from '@/components/StatusBadge'
import { Trophy } from '@/components/icons'

type Inbox = Awaited<ReturnType<typeof getDuelInboxForUser>>
type DuelRow = Inbox['pendingChallenges'][number]

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Menunggu',
  ACTIVE: 'Berlangsung',
  FINISHED: 'Selesai',
  DECLINED: 'Ditolak',
}

function opponentOf(duel: DuelRow, currentUserId: string) {
  return duel.challengerId === currentUserId ? duel.opponent : duel.challenger
}

function DuelCard({
  duel,
  currentUserId,
  children,
}: {
  duel: DuelRow
  currentUserId: string
  children?: React.ReactNode
}) {
  const opponent = opponentOf(duel, currentUserId)
  return (
    <div className="flex items-center justify-between gap-3 bg-white border border-gray-200 rounded-xl p-4">
      <div className="min-w-0">
        <p className="font-medium text-gray-900 truncate">{duel.quiz.name}</p>
        <p className="text-xs text-gray-500 mt-0.5">vs {opponent.name}</p>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <StatusBadge status={duel.status} variant="tag" label={STATUS_LABEL[duel.status]} />
        {children}
      </div>
    </div>
  )
}

function ChallengeResponseButtons({ duelId }: { duelId: string }) {
  const router = useRouter()
  const [loading, setLoading] = useState<'accept' | 'decline' | null>(null)

  const respond = async (action: 'accept' | 'decline') => {
    setLoading(action)
    await fetch(`/api/duels/${duelId}/${action}`, { method: 'POST' })
    setLoading(null)
    router.refresh()
  }

  return (
    <div className="flex gap-2">
      <button
        onClick={() => respond('accept')}
        disabled={loading !== null}
        className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
      >
        {loading === 'accept' ? '...' : 'Terima'}
      </button>
      <button
        onClick={() => respond('decline')}
        disabled={loading !== null}
        className="px-3 py-1.5 bg-gray-200 hover:bg-gray-300 disabled:opacity-50 text-gray-700 text-xs font-semibold rounded-lg"
      >
        {loading === 'decline' ? '...' : 'Tolak'}
      </button>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-6">
      <h2 className="text-sm font-semibold text-gray-700 mb-2">{title}</h2>
      {children}
    </div>
  )
}

export default function DuelInboxList({
  inbox,
  currentUserId,
}: {
  inbox: Inbox
  currentUserId: string
}) {
  const hasAny =
    inbox.pendingChallenges.length +
      inbox.myTurn.length +
      inbox.waitingOnOpponent.length +
      inbox.finished.length >
    0

  if (!hasAny) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
        Belum ada duel. Tantang teman untuk mulai!
      </div>
    )
  }

  return (
    <div>
      {inbox.pendingChallenges.length > 0 && (
        <Section title="Menantangmu">
          <div className="space-y-2">
            {inbox.pendingChallenges.map((d) => (
              <DuelCard key={d.id} duel={d} currentUserId={currentUserId}>
                <ChallengeResponseButtons duelId={d.id} />
              </DuelCard>
            ))}
          </div>
        </Section>
      )}

      {inbox.myTurn.length > 0 && (
        <Section title="Giliranmu">
          <div className="space-y-2">
            {inbox.myTurn.map((d) => (
              <Link key={d.id} href={`/duel/${d.id}/play`} className="block">
                <DuelCard duel={d} currentUserId={currentUserId}>
                  <span className="text-xs font-medium text-brand-600">Main sekarang →</span>
                </DuelCard>
              </Link>
            ))}
          </div>
        </Section>
      )}

      {inbox.waitingOnOpponent.length > 0 && (
        <Section title="Menunggu Lawan">
          <div className="space-y-2">
            {inbox.waitingOnOpponent.map((d) => (
              <Link key={d.id} href={`/duel/${d.id}`} className="block">
                <DuelCard duel={d} currentUserId={currentUserId} />
              </Link>
            ))}
          </div>
        </Section>
      )}

      {inbox.finished.length > 0 && (
        <Section title="Selesai">
          <div className="space-y-2">
            {inbox.finished.map((d) => (
              <Link key={d.id} href={`/duel/${d.id}`} className="block">
                <DuelCard duel={d} currentUserId={currentUserId}>
                  {d.status === 'FINISHED' && (
                    <span className="text-xs font-medium text-gray-500 flex items-center gap-1">
                      {d.winnerId === currentUserId && (
                        <Trophy className="w-3.5 h-3.5 text-amber-500" />
                      )}
                      {d.winnerId === null
                        ? 'Seri'
                        : d.winnerId === currentUserId
                          ? 'Menang'
                          : 'Kalah'}
                    </span>
                  )}
                </DuelCard>
              </Link>
            ))}
          </div>
        </Section>
      )}
    </div>
  )
}
