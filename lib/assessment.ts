import type { AssessmentAttempt, Prisma } from '@prisma/client'
import prisma from './prisma'
import { seededShuffle, shuffle, resolveCorrectAnswerText, DIFFICULTY_TIME } from './quizEngine'
import { awardXp } from './xp'
import { recordDailyActivity } from './streak'
import { recordActivity } from './activity'
import { evaluateAchievements } from './achievements'
import type { RoomQuestion } from './roomStore'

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

// ─── Sesi ujian Live (Sekolah Fase 2 M2 Slice B) ─────────────────────────────

// Muat soal Assessment dalam bentuk RoomQuestion, dipakai room Socket.io live
// yang sama persis dengan kuis biasa (lib/socketQuizHandlers.ts) — bukan
// seededShuffle (deterministik lintas reload) karena room live sudah menyimpan
// urutan soal apa adanya di Redis selama sesi berlangsung, sama seperti
// loadQuestionsFromDB untuk kuis live biasa.
export async function loadAssessmentQuestionsForRoom(
  assessmentId: string,
  shuffleQuestions: boolean,
  shuffleOptions: boolean
): Promise<RoomQuestion[]> {
  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    include: {
      questions: {
        orderBy: { order: 'asc' },
        include: { question: true },
      },
    },
  })
  if (!assessment) return []

  const ordered = shuffleQuestions ? shuffle(assessment.questions) : assessment.questions

  return ordered.map((aq) => {
    const q = aq.question
    let options = (q.options as string[] | null) ?? ['Benar', 'Salah']
    let correctAnswer = q.correctAnswer

    if (shuffleOptions && q.type === 'MULTIPLE_CHOICE' && options.length > 1) {
      const correctIdx = Number(q.correctAnswer)
      const correctText = options[correctIdx]
      const shuffled = shuffle(options)
      const newCorrectIdx = shuffled.indexOf(correctText)
      options = shuffled
      correctAnswer = String(newCorrectIdx)
    }

    const difficulty = q.difficulty as 'EASY' | 'MEDIUM' | 'HARD'
    return {
      id: q.id,
      content: q.content,
      type: q.type as 'MULTIPLE_CHOICE' | 'TRUE_FALSE',
      options,
      correctAnswer,
      points: aq.points ?? q.points, // sumber sama dengan gradeAndFinalizeAttempt
      imageUrl: q.imageUrl,
      explanation: q.explanation,
      difficulty,
      timeLimit: DIFFICULTY_TIME[difficulty] ?? 15,
    }
  })
}

// Finalisasi satu attempt di akhir sesi live: reuse gradeAndFinalizeAttempt apa
// adanya (M1) supaya skor/isCorrect/pointsAwarded konsisten dengan mode async,
// lalu tambahkan XP/streak/activity/achievement — SENGAJA tidak membuat
// QuizResult (beda dari finishQuizAttemptForUser di lib/quizCompletion.ts)
// karena assessmentId bukan Quiz.id asli.
export async function finishLiveAssessmentAttempt(
  userId: string,
  attemptId: string,
  displayName: string
): Promise<{ score: number; totalXp: number; currentStreak: number }> {
  const score = await prisma.$transaction((tx) =>
    gradeAndFinalizeAttempt(tx, attemptId, 'SUBMITTED')
  )

  await recordActivity(
    userId,
    'QUIZ_PLAYED',
    `${displayName} menyelesaikan ujian live dengan skor ${score}`
  )
  const totalXp = await awardXp(userId, 'QUIZ_COMPLETED', 20)
  const { currentStreak } = await recordDailyActivity(userId)
  await evaluateAchievements(userId).catch((err: unknown) =>
    console.error('[achievement] gagal evaluasi:', err)
  )

  return { score, totalXp, currentStreak }
}
