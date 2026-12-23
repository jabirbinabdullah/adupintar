import { Prisma } from '@prisma/client'
import type { AssessmentAttempt } from '@prisma/client'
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
//
// Soal SHORT_ANSWER sengaja TIDAK di-auto-grade di sini (butuh penilaian manual
// guru, lihat gradeShortAnswerBatch) — isCorrect/pointsAwarded dibiarkan null
// sebagai penanda "menunggu dinilai" selama jawabannya tidak kosong. Skor yang
// dikembalikan jadi skor sementara (cuma dari soal yang auto-graded); begitu
// guru menilai, attempt.score diperbarui lagi oleh gradeShortAnswerBatch.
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
    if (a.question.type === 'SHORT_ANSWER') continue // menunggu penilaian manual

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

// Attempt yang sudah selesai (boleh dinilai guru). Attempt yang masih berjalan
// tidak boleh: gradeAndFinalizeAttempt menghitung ulang skor saat submit dan
// akan membuang poin manual yang sudah diberikan.
export function finishedAttemptWhere(assessmentId?: string): Prisma.AssessmentAttemptWhereInput {
  return { assessmentId, status: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] } }
}

// Jawaban Isian Singkat yang menunggu dinilai guru. isCorrect null saja tidak
// cukup: semua baris jawaban dibuat saat attempt dimulai dan tetap null sampai
// attempt difinalisasi.
export function pendingGradingWhere(assessmentId?: string): Prisma.AssessmentAnswerWhereInput {
  return {
    answer: { not: null },
    isCorrect: null,
    question: { type: 'SHORT_ANSWER' },
    attempt: finishedAttemptWhere(assessmentId),
  }
}

export async function attemptNeedsManualGrading(attemptId: string): Promise<boolean> {
  const count = await prisma.assessmentAnswer.count({
    where: { attemptId, ...pendingGradingWhere() },
  })
  return count > 0
}

// Lazy sweep — finalisasi attempt yang expiresAt-nya sudah lewat tapi belum
// tersentuh request lain, sebelum halaman admin membacanya.
export async function finalizeExpiredAttempts(assessmentId: string): Promise<void> {
  const stale = await prisma.assessmentAttempt.findMany({
    where: { assessmentId, status: 'IN_PROGRESS', expiresAt: { lt: new Date() } },
    select: { id: true },
  })
  await Promise.all(stale.map((a) => loadAttemptEnforceExpiry(a.id)))
}

// Skor maksimum sebenarnya (jumlah poin semua soal, pakai override per-soal
// kalau ada) — dipakai alih-alih assessment._count.questions yang cuma benar
// kalau semua soal 1 poin.
export async function computeAssessmentMaxScore(assessmentId: string): Promise<number> {
  const questions = await prisma.assessmentQuestion.findMany({
    where: { assessmentId },
    include: { question: { select: { points: true } } },
  })
  return questions.reduce((sum, aq) => sum + (aq.points ?? aq.question.points), 0)
}

// Kesalahan input penilaian yang aman ditampilkan ke guru (pesan sudah dalam
// bahasa Indonesia). Error lain (mis. galat database) tidak boleh bocor ke klien.
// Satu transaksi menilai sampai MAX_GRADES_PER_REQUEST jawaban secara berurutan;
// batas bawaan Prisma (5 detik) terlalu sempit untuk kelas besar.
const GRADING_TRANSACTION_OPTIONS = { timeout: 20_000 }

export class GradingInputError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 = 400
  ) {
    super(message)
    this.name = 'GradingInputError'
  }
}

export interface ShortAnswerGrade {
  attemptId: string
  pointsAwarded: number
}

// Nilai manual satu soal Isian Singkat untuk banyak attempt sekaligus (dipanggil
// guru dari UI grading per-soal, lintas semua siswa). Jawaban yang tidak
// ditemukan atau belum dijawab (answer null, sudah 0 otomatis) dilewati.
// Mengembalikan userId siswa yang attempt-nya ikut dinilai, untuk dikirimi
// notifikasi "skor diperbarui" oleh caller.
export async function gradeShortAnswerBatch(
  assessmentId: string,
  questionId: string,
  grades: ShortAnswerGrade[]
): Promise<string[]> {
  const [question, assessmentQuestion] = await Promise.all([
    prisma.question
      .findUniqueOrThrow({
        where: { id: questionId },
        select: { type: true, points: true },
      })
      .catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
          throw new GradingInputError('Soal tidak ditemukan', 404)
        }
        throw error
      }),
    prisma.assessmentQuestion.findUnique({
      where: { assessmentId_questionId: { assessmentId, questionId } },
      select: { points: true },
    }),
  ])
  if (question.type !== 'SHORT_ANSWER') {
    throw new GradingInputError('Soal ini bukan tipe isian singkat')
  }
  if (!assessmentQuestion) {
    throw new GradingInputError('Soal tidak termasuk dalam ujian ini', 404)
  }
  const maxPoints = assessmentQuestion.points ?? question.points
  const invalid = grades.find((g) => g.pointsAwarded < 0 || g.pointsAwarded > maxPoints)
  if (invalid) {
    throw new GradingInputError(`Poin harus antara 0 dan ${maxPoints}`)
  }

  return prisma.$transaction(async (tx) => {
    const attemptIds = grades.map((g) => g.attemptId)
    const answers = await tx.assessmentAnswer.findMany({
      where: {
        attemptId: { in: attemptIds },
        questionId,
        attempt: finishedAttemptWhere(assessmentId),
      },
    })
    const answerByAttempt = new Map(answers.map((a) => [a.attemptId, a]))

    const touchedAttemptIds: string[] = []
    for (const g of grades) {
      const answer = answerByAttempt.get(g.attemptId)
      if (!answer || answer.answer === null) continue // tidak dijawab, sudah 0

      await tx.assessmentAnswer.update({
        where: { id: answer.id },
        data: { isCorrect: g.pointsAwarded === maxPoints, pointsAwarded: g.pointsAwarded },
      })
      touchedAttemptIds.push(g.attemptId)
    }

    const userIds: string[] = []
    for (const attemptId of touchedAttemptIds) {
      const allAnswers = await tx.assessmentAnswer.findMany({
        where: { attemptId },
        select: { pointsAwarded: true },
      })
      const score = allAnswers.reduce((sum, a) => sum + (a.pointsAwarded ?? 0), 0)
      const updated = await tx.assessmentAttempt.update({
        where: { id: attemptId },
        data: { score },
        select: { userId: true },
      })
      userIds.push(updated.userId)
    }
    return userIds
  }, GRADING_TRANSACTION_OPTIONS)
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

// Sesi live cuma punya tombol pilihan jawaban, sedangkan soal Isian Singkat
// butuh input teks dan dinilai manual — ujian yang memuatnya hanya bisa
// dikerjakan lewat mode biasa.
export async function assessmentHasShortAnswer(assessmentId: string): Promise<boolean> {
  const count = await prisma.assessmentQuestion.count({
    where: { assessmentId, question: { type: 'SHORT_ANSWER' } },
  })
  return count > 0
}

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
