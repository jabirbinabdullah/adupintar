import type { AssessmentAttempt, Prisma } from '@prisma/client'
import prisma from './prisma'
import { seededShuffle, resolveCorrectAnswerText } from './quizEngine'

type Tx = Prisma.TransactionClient

export interface AttemptQuestionForClient {
  id: string
  content: string
  imageUrl: string | null
  type: string
  options: string[] | null
}

interface AssessmentQuestionWithQuestion {
  order: number
  question: {
    id: string
    content: string
    imageUrl: string | null
    type: string
    options: Prisma.JsonValue
  }
}

// Susun daftar soal untuk ditampilkan ke siswa (tanpa correctAnswer), diacak
// deterministik per attempt kalau shuffleQuestions/shuffleOptions aktif.
export function buildAttemptQuestionsForClient(
  attemptId: string,
  assessment: { shuffleQuestions: boolean; shuffleOptions: boolean },
  assessmentQuestions: AssessmentQuestionWithQuestion[]
): AttemptQuestionForClient[] {
  const sorted = [...assessmentQuestions].sort((a, b) => a.order - b.order)
  const ordered = assessment.shuffleQuestions ? seededShuffle(sorted, `${attemptId}:order`) : sorted

  return ordered.map(({ question }) => {
    const options = Array.isArray(question.options) ? (question.options as string[]) : null
    const shuffledOptions =
      options && assessment.shuffleOptions
        ? seededShuffle(options, `${attemptId}:${question.id}`)
        : options
    return {
      id: question.id,
      content: question.content,
      imageUrl: question.imageUrl,
      type: question.type,
      options: shuffledOptions,
    }
  })
}

// Nilai & finalisasi satu attempt — dipakai baik oleh submit eksplisit siswa
// maupun oleh auto-submit ketika waktu habis. Jawaban dibandingkan sebagai teks
// opsi (bukan index), jadi tidak perlu remap index saat opsi diacak untuk tampilan.
export async function gradeAndFinalizeAttempt(
  tx: Tx,
  attemptId: string,
  status: 'SUBMITTED' | 'AUTO_SUBMITTED'
): Promise<number> {
  const attempt = await tx.assessmentAttempt.findUniqueOrThrow({ where: { id: attemptId } })

  const [answers, assessmentQuestions] = await Promise.all([
    tx.assessmentAnswer.findMany({ where: { attemptId }, include: { question: true } }),
    tx.assessmentQuestion.findMany({ where: { assessmentId: attempt.assessmentId } }),
  ])
  const pointsOverride = new Map(assessmentQuestions.map((aq) => [aq.questionId, aq.points]))

  let score = 0
  for (const a of answers) {
    if (a.answer === null) {
      await tx.assessmentAnswer.update({
        where: { id: a.id },
        data: { isCorrect: false, pointsAwarded: 0 },
      })
      continue
    }
    const correctText = resolveCorrectAnswerText(a.question)
    const isCorrect = a.answer === correctText
    const maxPoints = pointsOverride.get(a.questionId) ?? a.question.points
    const pointsAwarded = isCorrect ? maxPoints : 0
    score += pointsAwarded
    await tx.assessmentAnswer.update({
      where: { id: a.id },
      data: { isCorrect, pointsAwarded },
    })
  }

  await tx.assessmentAttempt.update({
    where: { id: attemptId },
    data: { status, submittedAt: new Date(), score },
  })

  return score
}

// Muat attempt, dan kalau statusnya masih IN_PROGRESS tapi expiresAt sudah
// lewat, finalisasi otomatis sebagai AUTO_SUBMITTED sebelum dikembalikan.
// Dipanggil di setiap endpoint yang membaca/menulis attempt — inilah
// enforcement waktu di server (bukan cuma tampilan timer di client).
export async function loadAttemptEnforceExpiry(
  attemptId: string
): Promise<AssessmentAttempt | null> {
  return prisma.$transaction(async (tx) => {
    const attempt = await tx.assessmentAttempt.findUnique({ where: { id: attemptId } })
    if (!attempt) return null
    if (attempt.status === 'IN_PROGRESS' && new Date() > attempt.expiresAt) {
      await gradeAndFinalizeAttempt(tx, attemptId, 'AUTO_SUBMITTED')
      return tx.assessmentAttempt.findUniqueOrThrow({ where: { id: attemptId } })
    }
    return attempt
  })
}
