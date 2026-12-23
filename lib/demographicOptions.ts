// ─── Pilihan isian profil demografis (opsional, butuh persetujuan) ────────────
// Dipisah dari lib/demographics.ts supaya bisa di-import Client Component tanpa
// ikut menarik Prisma.

export const GENDER_LABEL = { MALE: 'Laki-laki', FEMALE: 'Perempuan' } as const

export const COUNTRIES: Record<string, string> = {
  ID: 'Indonesia',
  MY: 'Malaysia',
  SG: 'Singapura',
  BN: 'Brunei Darussalam',
  TL: 'Timor Leste',
  TH: 'Thailand',
  PH: 'Filipina',
  VN: 'Vietnam',
  AU: 'Australia',
  JP: 'Jepang',
  SA: 'Arab Saudi',
  EG: 'Mesir',
  TR: 'Turki',
  OTHER: 'Negara lain',
}

export const PROVINCES = [
  'Aceh',
  'Sumatera Utara',
  'Sumatera Barat',
  'Riau',
  'Kepulauan Riau',
  'Jambi',
  'Sumatera Selatan',
  'Kepulauan Bangka Belitung',
  'Bengkulu',
  'Lampung',
  'DKI Jakarta',
  'Jawa Barat',
  'Banten',
  'Jawa Tengah',
  'DI Yogyakarta',
  'Jawa Timur',
  'Bali',
  'Nusa Tenggara Barat',
  'Nusa Tenggara Timur',
  'Kalimantan Barat',
  'Kalimantan Tengah',
  'Kalimantan Selatan',
  'Kalimantan Timur',
  'Kalimantan Utara',
  'Sulawesi Utara',
  'Gorontalo',
  'Sulawesi Tengah',
  'Sulawesi Barat',
  'Sulawesi Selatan',
  'Sulawesi Tenggara',
  'Maluku',
  'Maluku Utara',
  'Papua',
  'Papua Barat',
  'Papua Barat Daya',
  'Papua Tengah',
  'Papua Pegunungan',
  'Papua Selatan',
] as const

export const MIN_BIRTH_YEAR = 1920
