import prisma from './prisma'
import { isHeldByLiveSession, QuestionHeldError } from './liveQuestions'
import { buildAttemptQuestions, quizWithStagesInclude, type AttemptQuestion } from './quizEngine'
import { Prisma, type QuizAttempt } from '@prisma/client'

export class QuizNotFoundError extends Error {}
export class QuizEmptyError extends Error {}

// Buat QuizAttempt baru, atau kembalikan yang sudah IN_PROGRESS (idempoten) —
// dipakai baik oleh mode solo maupun tiap giliran duel (duelId diisi untuk duel).
export async function createOrResumeAttempt(
  userId: string,
  quizId: string,
  duelId?: string
): Promise<{ attempt: QuizAttempt; resumed: boolean }> {
  const existing = await prisma.quizAttempt.findFirst({
    where: { userId, quizId, duelId: duelId ?? null, status: 'IN_PROGRESS' },
  })
  if (existing) return { attempt: existing, resumed: true }

  const quiz = await prisma.quiz.findUnique({
    where: { id: quizId },
    include: quizWithStagesInclude,
  })
  if (!quiz) throw new QuizNotFoundError()

  const totalQuestions = quiz.stages.reduce((sum, s) => sum + s.questions.length, 0)
  if (totalQuestions === 0) throw new QuizEmptyError()

  const questionIds = quiz.stages.flatMap((s) => s.questions.map((q) => q.question.id))
  if (await isHeldByLiveSession(questionIds)) throw new QuestionHeldError()

  try {
    const attempt = await prisma.$transaction(async (tx) => {
      const created = await tx.quizAttempt.create({
        data: { userId, quizId, duelId: duelId ?? null },
      })
      // Urutan aktual dihitung ulang tiap request dari buildAttemptQuestions(attemptId, quiz)
      // (deterministik) — di sini kita hanya perlu tahu daftar questionId-nya.
      const attemptQuestions = buildAttemptQuestions(created.id, quiz)
      await tx.quizAttemptAnswer.createMany({
        data: attemptQuestions.map((q) => ({ attemptId: created.id, questionId: q.id })),
      })
      return created
    })
    return { attempt, resumed: false }
  } catch (err) {
    // Race: dua request nyaris bersamaan (mis. React double-invoke effect) lolos
    // dari cek findFirst di atas dan sama-sama coba create — constraint unik
    // [userId, quizId, duelId] (khusus attempt duel, duelId terisi) menahan yang
    // kedua. Alih-alih error ke client, kembalikan attempt yang berhasil dibuat.
    const isRaceOnUniqueDuelAttempt =
      err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002' && duelId
    if (isRaceOnUniqueDuelAttempt) {
      const race = await prisma.quizAttempt.findFirst({ where: { userId, quizId, duelId } })
      if (race) return { attempt: race, resumed: true }
    }
    throw err
  }
}

// Susun ulang daftar soal (deterministik) untuk sebuah attempt yang sudah ada.
export async function getAttemptQuestions(attempt: QuizAttempt): Promise<AttemptQuestion[]> {
  const quiz = await prisma.quiz.findUniqueOrThrow({
    where: { id: attempt.quizId },
    include: quizWithStagesInclude,
  })
  return buildAttemptQuestions(attempt.id, quiz)
}
