import type { Prisma } from '@prisma/client'

// Bentuk peserta untuk semua data yang sampai ke browser (halaman, respons API,
// event Socket.io): hanya kolom yang ditampilkan. Selalu pakai ini, sesuai aturan
// `select` eksplisit di CLAUDE.md.
export const publicParticipantInclude = {
  user: { select: { id: true, name: true, avatarUrl: true } },
  team: { select: { id: true, name: true, avatarUrl: true } },
} satisfies Prisma.RegistrationInclude

export const publicMatchInclude = {
  participant1: { include: publicParticipantInclude },
  participant2: { include: publicParticipantInclude },
  winner: { include: publicParticipantInclude },
} satisfies Prisma.MatchInclude

export type PublicRegistration = Prisma.RegistrationGetPayload<{
  include: typeof publicParticipantInclude
}>
export type PublicMatch = Prisma.MatchGetPayload<{ include: typeof publicMatchInclude }>
export type PublicStanding = Prisma.LeagueStandingGetPayload<{
  include: { registration: { include: typeof publicParticipantInclude } }
}>

export const participantName = (
  p: { user: { name: string } | null; team: { name: string } | null } | null,
  fallback = 'TBD'
): string => p?.user?.name ?? p?.team?.name ?? fallback
