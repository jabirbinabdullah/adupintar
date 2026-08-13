import type { Prisma } from '@prisma/client'
import prisma from './prisma'
import type { RoomQuestion } from './roomStore'

// Shuffle array (Fisher-Yates)
export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export const DIFFICULTY_TIME: Record<string, number> = { EASY: 10, MEDIUM: 15, HARD: 25 }

// Kirim soal ke client tanpa jawaban benar
export const forClient = (q: RoomQuestion) => {
  const { correctAnswer, explanation, ...rest } = q
  void correctAnswer
  void explanation
  return rest
}

export const quizWithStagesInclude = {
  stages: {
    orderBy: { order: 'asc' as const },
    include: {
      questions: {
        orderBy: { order: 'asc' as const },
        include: { question: true },
      },
    },
  },
} satisfies Prisma.QuizInclude

export type QuizWithStages = Prisma.QuizGetPayload<{ include: typeof quizWithStagesInclude }>

type QuizQuestion = QuizWithStages['stages'][number]['questions'][number]['question']

interface StageGroup {
  stagePointsCorrect: number
  stagePointsWrong: number
  questions: QuizQuestion[]
}

// Flatten Quiz.stages -> per-tahap grup soal (urut sesuai order query), tanpa diacak.
export function flattenQuizStages(quiz: QuizWithStages): StageGroup[] {
  return quiz.stages.map((stage) => ({
    stagePointsCorrect: stage.pointsCorrect,
    stagePointsWrong: stage.pointsWrong,
    questions: stage.questions.map((sq) => sq.question),
  }))
}

// Muat soal dari DB berdasarkan quizId — flatten semua tahap (dipakai live/Socket.io)
export async function loadQuestionsFromDB(
  quizId: string,
  shuffleQ: boolean,
  shuffleOpts: boolean
): Promise<RoomQuestion[]> {
  const quiz = await prisma.quiz.findUnique({
    where: { id: quizId },
    include: quizWithStagesInclude,
  })
  if (!quiz) return []

  // Flatten: urut per tahap, lalu per soal dalam tahap; bawa pointsCorrect dari stage
  const stageGroups = flattenQuizStages(quiz)
  const allItems = stageGroups.flatMap((g) => {
    const items = shuffleQ ? shuffle(g.questions) : g.questions
    return items.map((q) => ({ q, stagePointsCorrect: g.stagePointsCorrect }))
  })

  return allItems.map(({ q, stagePointsCorrect }) => {
    let options = (q.options as string[] | null) ?? ['Benar', 'Salah']
    let correctAnswer = q.correctAnswer

    if (shuffleOpts && q.type === 'MULTIPLE_CHOICE' && options.length > 1) {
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
      points: stagePointsCorrect,
      imageUrl: q.imageUrl,
      explanation: q.explanation,
      difficulty,
      timeLimit: DIFFICULTY_TIME[difficulty] ?? 15,
    }
  })
}

// ─── Deterministic seeded shuffle (dipakai Assessment & mode Solo/Duel) ──────
// PRNG mulberry32 — urutan soal/opsi yang diacak tetap konsisten tiap kali
// attempt yang sama di-resume (refresh halaman), tapi beda antar attempt.
function seededRandom(seed: number) {
  let t = seed + 0x6d2b79f5
  return function random() {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

function hashString(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) {
    h = (Math.imul(31, h) + s.charCodeAt(i)) | 0
  }
  return h
}

export function seededShuffle<T>(arr: T[], seed: string): T[] {
  const rand = seededRandom(hashString(seed))
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// ─── Mode Solo/Duel — attempt question building & grading ───────────────────

export interface AttemptQuestion {
  id: string
  content: string
  imageUrl: string | null
  type: 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER'
  options: string[] | null
  difficulty: 'EASY' | 'MEDIUM' | 'HARD'
  timeLimit: number
  points: number // poin yang didapat jika jawaban benar (dari QuizStage.pointsCorrect)
}

// Susun daftar soal untuk sebuah QuizAttempt, diacak deterministik per attemptId
// (stabil lintas refresh/resume) berdasarkan Quiz.shuffleQuestions/shuffleOptions.
// Tidak menyertakan correctAnswer — grading dilakukan terpisah lewat resolveCorrectAnswerText.
// Skor hanya dari jawaban benar (pointsCorrect) — sama seperti live mode di socket.ts,
// yang juga tidak menerapkan penalti pointsWrong meski field itu ada di skema.
export function buildAttemptQuestions(
  attemptId: string,
  quiz: QuizWithStages & { shuffleQuestions: boolean; shuffleOptions: boolean }
): AttemptQuestion[] {
  const stageGroups = flattenQuizStages(quiz)
  const allItems = stageGroups.flatMap((g, stageIdx) => {
    const items = quiz.shuffleQuestions
      ? seededShuffle(g.questions, `${attemptId}:order:${stageIdx}`)
      : g.questions
    return items.map((q) => ({ q, stagePointsCorrect: g.stagePointsCorrect }))
  })

  return allItems.map(({ q, stagePointsCorrect }) => {
    let options = (q.options as string[] | null) ?? ['Benar', 'Salah']
    if (quiz.shuffleOptions && q.type === 'MULTIPLE_CHOICE' && options.length > 1) {
      options = seededShuffle(options, `${attemptId}:${q.id}`)
    }
    const difficulty = q.difficulty as 'EASY' | 'MEDIUM' | 'HARD'
    return {
      id: q.id,
      content: q.content,
      imageUrl: q.imageUrl,
      type: q.type as 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER',
      options,
      difficulty,
      timeLimit: DIFFICULTY_TIME[difficulty] ?? 15,
      points: stagePointsCorrect,
    }
  })
}

// Resolusi teks jawaban benar dari Question — dipakai untuk membandingkan
// jawaban yang dikirim client (teks opsi), bukan index (karena opsi bisa
// diacak berbeda urutan tampil vs urutan asli di DB).
export function resolveCorrectAnswerText(question: {
  correctAnswer: string
  options: Prisma.JsonValue
}): string {
  const correctOptionIndex = Number(question.correctAnswer)
  const options = Array.isArray(question.options) ? (question.options as string[]) : null
  return options?.[correctOptionIndex] ?? question.correctAnswer
}

// Validasi timeSpent yang dikirim client: integer positif dalam rentang wajar (1-600 dtk)
export function validateTimeSpent(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 && raw <= 600
    ? Math.round(raw)
    : null
}
