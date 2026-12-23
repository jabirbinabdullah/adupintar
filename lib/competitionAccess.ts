import prisma from '@/lib/prisma'

type SessionUser = { id: string; role: 'USER' | 'ADMIN' }

// Boleh mengelola kompetisi: admin platform, atau ketua tim penyelenggaranya.
// Kompetisi yang tidak ada & yang bukan miliknya sama-sama false, supaya
// non-admin tidak bisa membedakan ID yang valid dari respons 403.
export async function canManageCompetition(
  user: SessionUser,
  competitionId: string
): Promise<boolean> {
  if (user.role === 'ADMIN') return true
  const competition = await prisma.competition.findUnique({
    where: { id: competitionId },
    select: { organizerTeam: { select: { leaderId: true } } },
  })
  return competition?.organizerTeam?.leaderId === user.id
}

// Ketua tim hanya boleh memakai paket kuis yang sudah dipublikasikan admin —
// paket privat bisa berisi soal ujian yang belum dirilis.
export async function isQuizAllowedForTeam(quizId: string): Promise<boolean> {
  const quiz = await prisma.quiz.findFirst({
    where: { id: quizId, isPublic: true, isFlagged: false },
    select: { id: true },
  })
  return quiz !== null
}
