import { randomInt } from 'crypto'
import prisma from '@/lib/prisma'
import { COUNTRIES, GENDER_LABEL } from '@/lib/demographicOptions'

// ─── Agregasi ─────────────────────────────────────────────────────────────────

// Ambang tampil saja tidak cukup: penyelenggara bisa mengisi kelompok dengan akun
// buatannya sendiri lalu melihat apakah satu orang target menggenapkannya. Karena
// itu tiap jumlah diberi derau acak SEBELUM dibandingkan dengan ambang, dan hasilnya
// dibekukan per kompetisi supaya derau tidak bisa dirata-rata lewat export berulang.
export const MIN_GROUP_SIZE = 10
const NOISE_EPSILON = 0.5
export const NO_GROUP_LABEL = 'Belum ada kelompok yang cukup besar untuk ditampilkan'

// Laplace diskret: selisih dua peubah geometrik (simpangan baku sekitar 2,8 orang).
const geometric = () => Math.floor(-Math.log(randomInt(1, 2 ** 32) / 2 ** 32) / NOISE_EPSILON)
const laplaceNoise = () => geometric() - geometric()

type Row = {
  gender: 'MALE' | 'FEMALE' | null
  birthYear: number | null
  country: string | null
  province: string | null
}

export type AggregateTable = { title: string; rows: [label: string, count: number][] }

const AGE_BANDS: [label: string, maxAge: number][] = [
  ['Di bawah 13 tahun', 12],
  ['13–15 tahun', 15],
  ['16–18 tahun', 18],
  ['19–24 tahun', 24],
  ['25–34 tahun', 34],
  ['35 tahun ke atas', Infinity],
]

const ageBand = (birthYear: number, year: number) =>
  AGE_BANDS.find(([, max]) => year - birthYear <= max)![0]

// Kelompok kecil dihilangkan tanpa menyebut jumlahnya: baris "sisanya" bisa dipakai
// menghitung balik kelompok yang disembunyikan dari total peserta.
function tabulate(title: string, labels: (string | null)[], noise: () => number): AggregateTable {
  const counts = new Map<string, number>()
  for (const label of labels) if (label) counts.set(label, (counts.get(label) ?? 0) + 1)
  const rows = [...counts]
    .map(([label, n]): [string, number] => [label, n + noise()])
    .filter(([, n]) => n >= MIN_GROUP_SIZE)
    .sort((a, b) => b[1] - a[1])
  return { title, rows }
}

export function aggregateDemographics(
  rows: Row[],
  year: number = new Date().getFullYear(),
  noise: () => number = laplaceNoise
): AggregateTable[] {
  const table = (title: string, label: (r: Row) => string | null) =>
    tabulate(title, rows.map(label), noise)
  return [
    table('Gender', (r) => (r.gender ? GENDER_LABEL[r.gender] : null)),
    table('Kelompok Usia', (r) => (r.birthYear ? ageBand(r.birthYear, year) : null)),
    table('Negara', (r) => (r.country ? (COUNTRIES[r.country] ?? null) : null)),
    table('Provinsi (Indonesia)', (r) => r.province),
  ]
}

// Agregat satu kompetisi. Dihitung sekali pada panggilan pertama, lalu selalu
// dibaca dari snapshot. Jangan panggil selama pendaftaran masih buka.
export async function getCompetitionDemographics(
  competitionId: string,
  userIds: string[]
): Promise<AggregateTable[]> {
  const saved = await prisma.demographicsSnapshot.findUnique({ where: { competitionId } })
  if (saved) return saved.tables as AggregateTable[]

  // Hanya kolom yang diagregasi — tanpa userId, supaya tidak bisa bocor per orang.
  const rows = await prisma.userDemographics.findMany({
    where: { userId: { in: [...new Set(userIds)] } },
    select: { gender: true, birthYear: true, country: true, province: true },
  })
  // update kosong: kalau export lain lebih dulu menyimpan, hasil itulah yang dipakai.
  const snapshot = await prisma.demographicsSnapshot.upsert({
    where: { competitionId },
    create: { competitionId, tables: aggregateDemographics(rows) },
    update: {},
  })
  return snapshot.tables as AggregateTable[]
}
