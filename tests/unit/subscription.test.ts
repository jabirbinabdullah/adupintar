import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ default: {} }))

import {
  displayStatus,
  isOrganizerActive,
  jakartaMonthRange,
  readableTextColor,
  resolveBranding,
} from '@/lib/subscription'

const NOW = new Date('2026-12-23T05:00:00Z')
const FUTURE = new Date('2027-01-01T00:00:00Z')
const PAST = new Date('2026-12-01T00:00:00Z')
const ACTIVE = { plan: 'ORGANIZER', status: 'ACTIVE', periodEnd: FUTURE } as const

describe('isOrganizerActive', () => {
  it('aktif hanya kalau plan, status, dan periodEnd semuanya memenuhi', () => {
    expect(isOrganizerActive(ACTIVE, NOW)).toBe(true)
  })

  it.each([
    ['tim tanpa langganan', null],
    ['plan gratis', { ...ACTIVE, plan: 'FREE' as const }],
    ['status dibatalkan', { ...ACTIVE, status: 'CANCELED' as const }],
    ['periode sudah lewat', { ...ACTIVE, periodEnd: PAST }],
    ['periode tepat berakhir sekarang', { ...ACTIVE, periodEnd: NOW }],
    ['periodEnd kosong (bukan gratis selamanya)', { ...ACTIVE, periodEnd: null }],
  ])('tidak aktif: %s', (_label, sub) => {
    expect(isOrganizerActive(sub, NOW)).toBe(false)
  })

  it('status ACTIVE yang lewat jatuh tempo ditampilkan sebagai EXPIRED', () => {
    expect(displayStatus({ ...ACTIVE, periodEnd: PAST }, NOW)).toBe('EXPIRED')
    expect(displayStatus(ACTIVE, NOW)).toBe('ACTIVE')
  })
})

describe('jakartaMonthRange', () => {
  it('memakai batas bulan WIB, bukan UTC', () => {
    // 31 Des 18:00 UTC = 1 Jan 01:00 WIB
    const { start, end } = jakartaMonthRange(new Date('2026-12-31T18:00:00Z'))
    expect(start.toISOString()).toBe('2026-12-31T17:00:00.000Z')
    expect(end.toISOString()).toBe('2027-01-31T17:00:00.000Z')
  })

  it('satu jam sebelum tengah malam WIB masih bulan lama', () => {
    const { start, end } = jakartaMonthRange(new Date('2026-12-31T16:00:00Z'))
    expect(start.toISOString()).toBe('2026-11-30T17:00:00.000Z')
    expect(end.toISOString()).toBe('2026-12-31T17:00:00.000Z')
  })
})

describe('resolveBranding', () => {
  const competition = {
    sponsorName: 'Toko Buku',
    sponsorLogoUrl: null,
    sponsorUrl: 'https://toko.example',
    organizerTeam: {
      name: 'Tim A',
      avatarUrl: null,
      brandName: 'OSIS SMA 1',
      brandColor: '#ffee00',
      subscription: ACTIVE,
    },
  }

  it('memuat nama tampilan, warna, dan sponsor saat langganan aktif', () => {
    expect(resolveBranding(competition, NOW)).toMatchObject({
      name: 'OSIS SMA 1',
      color: '#ffee00',
      textColor: '#000000',
      sponsor: { name: 'Toko Buku', url: 'https://toko.example' },
    })
  })

  it('null saat langganan berakhir walau datanya masih tersimpan', () => {
    const organizerTeam = {
      ...competition.organizerTeam,
      subscription: { ...ACTIVE, periodEnd: PAST },
    }
    expect(resolveBranding({ ...competition, organizerTeam }, NOW)).toBeNull()
  })

  it('null untuk kompetisi platform', () => {
    expect(resolveBranding({ ...competition, organizerTeam: null }, NOW)).toBeNull()
  })
})

describe('readableTextColor', () => {
  const luminance = (hex: string) =>
    [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0)

  it('selalu memberi kontras minimal 4.5:1', () => {
    for (let v = 0; v < 0xffffff; v += 65_521) {
      const bg = `#${v.toString(16).padStart(6, '0')}`
      const [hi, lo] = [luminance(bg), luminance(readableTextColor(bg))].sort((a, b) => b - a)
      expect((hi + 0.05) / (lo + 0.05), bg).toBeGreaterThanOrEqual(4.5)
    }
  })
})
