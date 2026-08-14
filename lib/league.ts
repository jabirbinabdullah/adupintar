import prisma from '@/lib/prisma'
import { jakartaDateString } from '@/lib/dateJakarta'
import type { LeagueTier } from '@prisma/client'

const ONE_DAY_MS = 24 * 60 * 60 * 1000

// Band tier liga mingguan berdasarkan total XP (bukan XP minggu berjalan) —
// dicek dari tertinggi ke terendah, band pertama yang cocok dipakai.
const TIER_THRESHOLDS: { tier: LeagueTier; min: number }[] = [
  { tier: 'DIAMOND', min: 5000 },
  { tier: 'PLATINUM', min: 2000 },
  { tier: 'GOLD', min: 500 },
  { tier: 'SILVER', min: 100 },
  { tier: 'BRONZE', min: 0 },
]

export function tierForTotalXp(totalXp: number): LeagueTier {
  return TIER_THRESHOLDS.find((t) => totalXp >= t.min)!.tier
}

export const TIER_LABEL: Record<LeagueTier, string> = {
  BRONZE: 'Perunggu',
  SILVER: 'Perak',
  GOLD: 'Emas',
  PLATINUM: 'Platina',
  DIAMOND: 'Berlian',
}

// Senin sebagai awal minggu liga, dalam tanggal kalender WIB — dijadikan string
// dulu (bukan operasi Date langsung) supaya konsisten dengan jakartaDateString
// di lib/streak.ts dan aman dari pergeseran zona waktu saat dihitung day-of-week.
export function currentWeekStartJakarta(d: Date = new Date()): string {
  const todayStr = jakartaDateString(d)
  const asUtcMidnight = new Date(`${todayStr}T00:00:00Z`)
  const dayOfWeek = asUtcMidnight.getUTCDay() // 0=Minggu..6=Sabtu
  const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1
  const monday = new Date(asUtcMidnight.getTime() - diffToMonday * ONE_DAY_MS)
  return monday.toISOString().slice(0, 10)
}

export function previousWeekStartJakarta(d: Date = new Date()): string {
  const current = currentWeekStartJakarta(d)
  const asUtcMidnight = new Date(`${current}T00:00:00Z`)
  return new Date(asUtcMidnight.getTime() - 7 * ONE_DAY_MS).toISOString().slice(0, 10)
}

// Dipanggil dari awardXp setiap kali XP bertambah/berkurang. Tier dikunci ke
// entri pertama user di minggu berjalan (dari totalXp saat itu) — supaya user
// tidak berpindah liga di tengah minggu hanya karena naik-turun sedikit XP,
// mirip mekanik liga mingguan Duolingo.
export async function addWeeklyLeagueXp(
  userId: string,
  amount: number,
  totalXpAfter: number
): Promise<void> {
  const weekStart = currentWeekStartJakarta()

  const existingEntry = await prisma.weeklyLeagueEntry.findFirst({
    where: { userId, league: { weekStart } },
  })

  if (existingEntry) {
    await prisma.weeklyLeagueEntry.update({
      where: { id: existingEntry.id },
      data: { xpGained: { increment: amount } },
    })
    return
  }

  const tier = tierForTotalXp(totalXpAfter)
  const league = await prisma.weeklyLeague.upsert({
    where: { weekStart_tier: { weekStart, tier } },
    create: { weekStart, tier },
    update: {},
  })
  await prisma.weeklyLeagueEntry.create({
    data: { leagueId: league.id, userId, xpGained: amount },
  })
}

export type WeeklyLeagueView = {
  tier: LeagueTier
  weekStart: string
  entries: {
    userId: string
    name: string
    avatarUrl: string | null
    xpGained: number
    rank: number
  }[]
}

// Dipakai bersama oleh Server Component (app/profile, app/leaderboard) dan
// route API pages/api/gamification/leagues.ts — null kalau user belum punya
// entri liga minggu ini (belum dapat XP sejak minggu dimulai).
export async function getWeeklyLeagueForUser(userId: string): Promise<WeeklyLeagueView | null> {
  const weekStart = currentWeekStartJakarta()

  const myEntry = await prisma.weeklyLeagueEntry.findFirst({
    where: { userId, league: { weekStart } },
    select: { leagueId: true },
  })
  if (!myEntry) return null

  const league = await prisma.weeklyLeague.findUniqueOrThrow({
    where: { id: myEntry.leagueId },
    include: {
      entries: {
        orderBy: { xpGained: 'desc' },
        include: { user: { select: { id: true, name: true, avatarUrl: true } } },
      },
    },
  })

  return {
    tier: league.tier,
    weekStart: league.weekStart,
    entries: league.entries.map((e, i) => ({
      userId: e.userId,
      name: e.user.name,
      avatarUrl: e.user.avatarUrl,
      xpGained: e.xpGained,
      rank: i + 1,
    })),
  }
}

export type FinalizedLeagueEntry = {
  userId: string
  tier: LeagueTier
  rank: number
  xpGained: number
}

// Dipicu cron mingguan (pages/api/cron/league-finalize.ts). Mengunci ranking
// final tiap entri liga minggu LALU (bukan minggu berjalan) dan mengembalikannya
// supaya pemanggil bisa kirim notifikasi/broadcast — sengaja dipisah dari
// lib/notifications.ts (import lib/webPush.ts di module-load time & butuh env
// VAPID) supaya lib/league.ts tetap ringan untuk dipanggil dari awardXp.
// Idempotent — liga yang entrinya sudah punya rank dilewati.
export async function finalizePreviousWeekRankings(): Promise<FinalizedLeagueEntry[]> {
  const weekStart = previousWeekStartJakarta()

  const leagues = await prisma.weeklyLeague.findMany({
    where: { weekStart },
    include: { entries: { orderBy: { xpGained: 'desc' } } },
  })

  const finalized: FinalizedLeagueEntry[] = []

  for (const league of leagues) {
    if (league.entries.length === 0 || league.entries[0].rank !== null) continue

    const ranked = league.entries.map((e, i) => ({ ...e, rank: i + 1 }))
    await prisma.$transaction(
      ranked.map((e) =>
        prisma.weeklyLeagueEntry.update({ where: { id: e.id }, data: { rank: e.rank } })
      )
    )

    for (const entry of ranked) {
      finalized.push({
        userId: entry.userId,
        tier: league.tier,
        rank: entry.rank,
        xpGained: entry.xpGained,
      })
    }
  }

  return finalized
}
