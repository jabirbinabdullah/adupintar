// Satu sumber kebenaran untuk warna badge status/tag di seluruh app.
// Sebelumnya tiap halaman mendefinisikan Record<string, string> warna sendiri-sendiri,
// akibatnya status yang sama (mis. FINISHED) bisa tampil abu-abu di satu halaman
// dan biru/hijau di halaman lain. Semua lookup warna sekarang lewat file ini —
// lihat components/StatusBadge.tsx.

export type BadgeTone =
  'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'purple' | 'orange' | 'brand'

export const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-gray-100 text-gray-600',
  info: 'bg-blue-100 text-blue-700',
  success: 'bg-green-100 text-green-700',
  warning: 'bg-yellow-100 text-yellow-700',
  danger: 'bg-red-100 text-red-700',
  purple: 'bg-purple-100 text-purple-700',
  orange: 'bg-orange-100 text-orange-700',
  brand: 'bg-brand-50 text-brand-700',
}

// Mapping status/enum Prisma → tone kanonis. Kalau sebuah status dipakai di
// beberapa domain (kompetisi, match, duel, assessment, dst) warnanya WAJIB
// sama di semua tempat, jadi jangan buat map lokal baru di halaman — tambah di sini.
export const STATUS_TONE: Record<string, BadgeTone> = {
  // status umum (Competition, Match, Duel, QuizAttempt)
  PENDING: 'warning',
  IN_PROGRESS: 'info',
  ACTIVE: 'info',
  FINISHED: 'success',
  DECLINED: 'danger',

  // Assessment
  DRAFT: 'neutral',
  PUBLISHED: 'success',
  CLOSED: 'neutral',

  // AttemptStatus
  SUBMITTED: 'success',
  AUTO_SUBMITTED: 'warning',

  // Invitation
  ACCEPTED: 'success',
  EXPIRED: 'neutral',

  // Subscription (Organizer)
  FREE: 'neutral',
  ORGANIZER: 'brand',
  CANCELED: 'danger',

  // Difficulty
  EASY: 'success',
  MEDIUM: 'warning',
  HARD: 'danger',

  // CompetitionType
  INDIVIDUAL: 'info',
  TEAM: 'purple',
  QUIZ: 'orange',

  // CompetitionFormat
  SINGLE_ELIMINATION: 'orange',
  ROUND_ROBIN: 'success',
  HYBRID: 'neutral',
  DOUBLE_ELIMINATION: 'purple',
  SWISS: 'brand',

  // StageType (paket soal)
  WAJIB: 'info',
  REBUTAN: 'orange',
  LEMPARAN: 'purple',
  CHALLENGE: 'orange',

  // Status penilaian manual (SHORT_ANSWER) — bukan enum Prisma, label turunan di UI
  GRADING_PENDING: 'warning',
  GRADING_PARTIAL: 'warning',
  GRADING_CORRECT: 'success',
  GRADING_WRONG: 'danger',
}

export function toneForStatus(status: string): BadgeTone {
  return STATUS_TONE[status] ?? 'neutral'
}
