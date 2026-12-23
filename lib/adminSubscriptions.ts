import prisma from '@/lib/prisma'
import { displayStatus, isOrganizerActive, jakartaMonthRange } from '@/lib/subscription'

const PAGE_SIZE = 100

// Dipakai halaman /admin/subscriptions (render awal) dan API pencariannya.
export async function listTeamSubscriptions(q = '') {
  const { start, end } = jakartaMonthRange()
  const teams = await prisma.team.findMany({
    where: q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { leader: { name: { contains: q, mode: 'insensitive' } } },
            { leader: { email: { contains: q, mode: 'insensitive' } } },
          ],
        }
      : {},
    select: {
      id: true,
      name: true,
      leader: { select: { name: true, email: true } },
      subscription: { select: { plan: true, status: true, periodEnd: true } },
      _count: {
        select: { organizedCompetitions: { where: { createdAt: { gte: start, lt: end } } } },
      },
    },
    orderBy: { name: 'asc' },
    take: PAGE_SIZE,
  })

  return teams.map((t) => ({
    id: t.id,
    name: t.name,
    leader: t.leader,
    competitionsThisMonth: t._count.organizedCompetitions,
    plan: t.subscription?.plan ?? ('FREE' as const),
    // status tersimpan (untuk form) vs status efektif (untuk badge)
    status: t.subscription?.status ?? ('ACTIVE' as const),
    effectiveStatus: t.subscription ? displayStatus(t.subscription) : ('ACTIVE' as const),
    organizerActive: isOrganizerActive(t.subscription),
    periodEnd: t.subscription?.periodEnd?.toISOString() ?? null,
  }))
}

export type TeamSubscriptionRow = Awaited<ReturnType<typeof listTeamSubscriptions>>[number]
