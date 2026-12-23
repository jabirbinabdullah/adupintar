import type { Competition, Subscription, Team } from '@prisma/client'
import type { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { jakartaDateString } from '@/lib/dateJakarta'

// ─── Aturan tier (Fase 8.4) ───────────────────────────────────────────────────

export const FREE_MONTHLY_COMPETITION_LIMIT = 3

// Hanya untuk ditampilkan — pembayaran terjadi di luar aplikasi, jadi tidak ada
// logika yang boleh bergantung pada angka ini.
export const ORGANIZER_PRICE_IDR = 100_000

type SubscriptionState = Pick<Subscription, 'plan' | 'status' | 'periodEnd'>

// Satu-satunya penentu "tim ini berbayar". periodEnd ikut dicek supaya langganan
// yang lewat jatuh tempo langsung tidak berlaku tanpa menunggu admin/cron.
// periodEnd kosong dianggap TIDAK aktif, supaya salah input tidak jadi gratis selamanya.
export function isOrganizerActive(
  sub: SubscriptionState | null | undefined,
  now: Date = new Date()
): boolean {
  return (
    sub?.plan === 'ORGANIZER' &&
    sub.status === 'ACTIVE' &&
    sub.periodEnd !== null &&
    sub.periodEnd > now
  )
}

// Status untuk ditampilkan: ACTIVE yang sudah lewat periodEnd tampil EXPIRED.
export function displayStatus(sub: SubscriptionState, now: Date = new Date()) {
  if (sub.plan === 'ORGANIZER' && sub.status === 'ACTIVE' && !isOrganizerActive(sub, now)) {
    return 'EXPIRED' as const
  }
  return sub.status
}

// ─── Kuota bulanan ────────────────────────────────────────────────────────────

// Batas bulan kalender di WIB (UTC+7, tanpa DST), konsisten dengan streak & liga.
export function jakartaMonthRange(now: Date = new Date()): { start: Date; end: Date } {
  const [year, month] = jakartaDateString(now).split('-').map(Number)
  const at = (y: number, m: number) => new Date(Date.UTC(y, m, 1, -7))
  return { start: at(year, month - 1), end: at(year, month) }
}

export type CompetitionQuota = {
  used: number
  limit: number | null // null = tanpa batas
  remaining: number | null
  resetsAt: Date
}

// Semua kompetisi milik tim yang dibuat bulan berjalan dihitung, apa pun
// statusnya. Menghapus kompetisi PENDING otomatis mengembalikan kuota.
export async function getCompetitionQuota(
  teamId: string,
  sub: SubscriptionState | null | undefined,
  db: Pick<Prisma.TransactionClient, 'competition'> = prisma,
  now: Date = new Date()
): Promise<CompetitionQuota> {
  const { start, end } = jakartaMonthRange(now)
  const used = await db.competition.count({
    where: { organizerTeamId: teamId, createdAt: { gte: start, lt: end } },
  })
  const limit = isOrganizerActive(sub, now) ? null : FREE_MONTHLY_COMPETITION_LIMIT
  return {
    used,
    limit,
    remaining: limit === null ? null : Math.max(0, limit - used),
    resetsAt: end,
  }
}

export class QuotaExceededError extends Error {
  constructor() {
    super(
      `Tim Anda sudah membuat ${FREE_MONTHLY_COMPETITION_LIMIT} kompetisi bulan ini, batas untuk tier gratis. ` +
        'Tunggu bulan depan atau berlangganan Organizer untuk membuat tanpa batas.'
    )
  }
}

// Hitung-lalu-buat dalam satu transaksi dengan baris Team dikunci, supaya
// beberapa request bersamaan tidak bisa sama-sama lolos di slot terakhir.
export async function createTeamCompetition(
  teamId: string,
  data: Omit<Prisma.CompetitionUncheckedCreateInput, 'organizerTeamId'>
): Promise<Competition> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${teamId} FOR UPDATE`
    const sub = await tx.subscription.findUnique({ where: { teamId } })
    const quota = await getCompetitionQuota(teamId, sub, tx)
    if (quota.remaining === 0) throw new QuotaExceededError()
    return tx.competition.create({ data: { ...data, organizerTeamId: teamId } })
  })
}

// ─── Branding & sponsor ───────────────────────────────────────────────────────

export const DEFAULT_BRAND_COLOR = '#4f46e5'

// Kolom tim yang dibutuhkan untuk memutuskan & menampilkan branding.
export const organizerTeamSelect = {
  id: true,
  name: true,
  avatarUrl: true,
  brandName: true,
  brandColor: true,
  subscription: { select: { plan: true, status: true, periodEnd: true } },
} satisfies Prisma.TeamSelect

type OrganizerTeam = Pick<Team, 'name' | 'avatarUrl' | 'brandName' | 'brandColor'> & {
  subscription: SubscriptionState | null
}

// Hitam atau putih, mana yang kontrasnya lebih tinggi menurut luminansi WCAG —
// selalu ≥ 4.5:1 terhadap warna latar apa pun yang dipilih tim.
export function readableTextColor(hex: string): '#000000' | '#ffffff' {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05) ? '#000000' : '#ffffff'
}

export type CompetitionBranding = {
  name: string
  logoUrl: string | null
  color: string
  textColor: string
  sponsor: { name: string; logoUrl: string | null; url: string | null } | null
}

// null = tampilkan halaman standar (kompetisi platform, tier gratis, atau
// langganan berakhir). Semua tampilan branding wajib lewat fungsi ini.
export function resolveBranding(
  competition: Pick<Competition, 'sponsorName' | 'sponsorLogoUrl' | 'sponsorUrl'> & {
    organizerTeam: OrganizerTeam | null
  },
  now: Date = new Date()
): CompetitionBranding | null {
  const team = competition.organizerTeam
  if (!team || !isOrganizerActive(team.subscription, now)) return null
  const color = team.brandColor ?? DEFAULT_BRAND_COLOR
  return {
    name: team.brandName ?? team.name,
    logoUrl: team.avatarUrl,
    color,
    textColor: readableTextColor(color),
    sponsor: competition.sponsorName
      ? {
          name: competition.sponsorName,
          logoUrl: competition.sponsorLogoUrl,
          url: competition.sponsorUrl,
        }
      : null,
  }
}
