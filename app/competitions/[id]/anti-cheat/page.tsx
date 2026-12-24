import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { canManageCompetition } from '@/lib/competitionAccess'
import NavbarWrapper from '@/components/NavbarWrapper'

const EVENT_LABEL: Record<string, string> = {
  TAB_SWITCH: 'Pindah Tab',
  WINDOW_BLUR: 'Jendela Tidak Fokus',
  COPY_ATTEMPT: 'Percobaan Copy',
  PASTE_ATTEMPT: 'Percobaan Paste',
}

export default async function CompetitionAntiCheatPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')
  if (!(await canManageCompetition(session.user, id))) notFound()

  const competition = await prisma.competition.findUnique({
    where: { id },
    select: { id: true, name: true, type: true, organizerTeamId: true },
  })
  if (!competition) notFound()

  const backHref = competition.organizerTeamId
    ? `/team/competitions/${id}`
    : `/admin/competitions/${id}`

  if (competition.type !== 'QUIZ') {
    return (
      <NavbarWrapper>
        <Link
          href={backHref}
          className="text-sm text-gray-400 hover:text-gray-600 mb-3 inline-block"
        >
          ← Kembali ke Kompetisi
        </Link>
        <p className="text-sm text-gray-500">
          Log anti-cheat hanya tersedia untuk kompetisi bertipe Kuis.
        </p>
      </NavbarWrapper>
    )
  }

  const events = await prisma.antiCheatEvent.findMany({
    where: { competitionId: id },
    include: {
      user: { select: { name: true, email: true } },
      match: { select: { round: true } },
    },
    orderBy: { occurredAt: 'asc' },
  })

  const byUser = new Map<string, { name: string; email: string; events: typeof events }>()
  for (const e of events) {
    if (!e.userId || !e.user) continue
    const existing = byUser.get(e.userId)
    if (existing) {
      existing.events.push(e)
    } else {
      byUser.set(e.userId, { name: e.user.name, email: e.user.email, events: [e] })
    }
  }

  return (
    <NavbarWrapper>
      <Link href={backHref} className="text-sm text-gray-400 hover:text-gray-600 mb-3 inline-block">
        ← Kembali ke Kompetisi
      </Link>
      <h1 className="text-2xl font-bold text-gray-900 mb-1">Log Anti-Cheat</h1>
      <p className="text-sm text-gray-500 mb-6">{competition.name}</p>

      {byUser.size === 0 ? (
        <p className="text-sm text-gray-400">
          Belum ada event anti-cheat tercatat (pindah tab, jendela tidak fokus, atau percobaan
          copy/paste) selama match kuis kompetisi ini berlangsung.
        </p>
      ) : (
        <div className="space-y-4">
          {[...byUser.entries()].map(([userId, u]) => {
            const counts = u.events.reduce<Record<string, number>>((acc, e) => {
              acc[e.type] = (acc[e.type] ?? 0) + 1
              return acc
            }, {})
            return (
              <div key={userId} className="bg-red-50 border border-red-200 rounded-xl p-4">
                <div className="flex items-center justify-between flex-wrap gap-1 mb-2">
                  <p className="text-sm font-semibold text-red-700">
                    {u.name} <span className="text-red-400 font-normal">({u.email})</span>
                  </p>
                  <p className="text-xs text-red-600">{u.events.length} event</p>
                </div>
                <div className="flex gap-2 flex-wrap mb-3">
                  {Object.entries(counts).map(([type, count]) => (
                    <span
                      key={type}
                      className="text-xs bg-white border border-red-200 rounded px-2 py-1"
                    >
                      {EVENT_LABEL[type] ?? type}: <strong>{count}</strong>
                    </span>
                  ))}
                </div>
                <div className="max-h-40 overflow-y-auto text-xs text-red-800 space-y-1">
                  {u.events.map((e) => (
                    <p key={e.id}>
                      {new Date(e.occurredAt).toLocaleTimeString('id-ID')}
                      {e.match ? ` · Ronde ${e.match.round}` : ''} — {EVENT_LABEL[e.type] ?? e.type}
                    </p>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </NavbarWrapper>
  )
}
