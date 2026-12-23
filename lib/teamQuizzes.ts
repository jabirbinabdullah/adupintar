import prisma from '@/lib/prisma'

// Paket kuis yang boleh dipilih ketua tim — syaratnya harus sama dengan
// isQuizAllowedForTeam di lib/competitionAccess.ts (penegakannya di sana).
export function listQuizzesForTeam() {
  return prisma.quiz.findMany({
    where: { isPublic: true, isFlagged: false },
    select: { id: true, name: true, _count: { select: { stages: true } } },
    orderBy: { name: 'asc' },
  })
}
