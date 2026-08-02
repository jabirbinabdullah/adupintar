import type { AssessmentAttempt, Prisma } from '@prisma/client'
import prisma from './prisma'

type Tx = Prisma.TransactionClient

// PRNG deterministik (mulberry32) — dipakai supaya urutan soal/opsi yang diacak
// tetap konsisten tiap kali attempt yang sama di-resume (refresh halaman),
// tapi tetap beda antar attempt/siswa. Tidak perlu simpan urutan hasil acak ke DB.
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

function seededShuffle<T>(arr: T[], seed: string): T[] {
  const rand = seededRandom(hashString(seed))
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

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
    const correctOptionIndex = Number(a.question.correctAnswer)
    const options = Array.isArray(a.question.options) ? (a.question.options as string[]) : null
    const correctText = options?.[correctOptionIndex] ?? a.question.correctAnswer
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
