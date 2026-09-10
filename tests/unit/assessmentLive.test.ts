import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('@/lib/prisma', () => ({
  default: {
    assessment: { findUnique: vi.fn() },
    assessmentAttempt: { findUniqueOrThrow: vi.fn(), update: vi.fn() },
    assessmentAnswer: { findMany: vi.fn(), update: vi.fn() },
    assessmentQuestion: { findMany: vi.fn() },
    $transaction: vi.fn(),
  },
}))
vi.mock('@/lib/xp', () => ({ awardXp: vi.fn().mockResolvedValue(120) }))
vi.mock('@/lib/streak', () => ({
  recordDailyActivity: vi.fn().mockResolvedValue({ currentStreak: 3, isNewDay: true }),
}))
vi.mock('@/lib/activity', () => ({ recordActivity: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/achievements', () => ({
  evaluateAchievements: vi.fn().mockResolvedValue(undefined),
}))

import prisma from '@/lib/prisma'
import { awardXp } from '@/lib/xp'
import { recordDailyActivity } from '@/lib/streak'
import { recordActivity } from '@/lib/activity'
import { loadAssessmentQuestionsForRoom, finishLiveAssessmentAttempt } from '@/lib/assessment'

const Q1 = {
  id: 'q1',
  content: 'Ibu kota Indonesia?',
  imageUrl: null,
  explanation: null,
  type: 'MULTIPLE_CHOICE',
  options: ['Jakarta', 'Bandung'],
  correctAnswer: '0',
  points: 10,
  difficulty: 'EASY',
}
const Q2 = {
  id: 'q2',
  content: 'Matahari terbit dari timur',
  imageUrl: null,
  explanation: null,
  type: 'TRUE_FALSE',
  options: ['Benar', 'Salah'],
  correctAnswer: '0',
  points: 5,
  difficulty: 'MEDIUM',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: unknown) => {
    return (fn as (tx: typeof prisma) => unknown)(prisma)
  })
})

describe('loadAssessmentQuestionsForRoom', () => {
  it('memetakan AssessmentQuestion ke bentuk RoomQuestion, pakai points override', async () => {
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({
      questions: [
        { order: 1, points: 20, question: Q1 }, // override 10 -> 20
        { order: 2, points: null, question: Q2 }, // pakai Question.points (5)
      ],
    } as never)

    const result = await loadAssessmentQuestionsForRoom('a1', false, false)

    expect(result).toHaveLength(2)
    expect(result[0]).toMatchObject({
      id: 'q1',
      points: 20,
      correctAnswer: '0',
      options: Q1.options,
    })
    expect(result[1]).toMatchObject({ id: 'q2', points: 5 })
  })

  it('mengembalikan array kosong kalau assessment tidak ditemukan', async () => {
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue(null)
    const result = await loadAssessmentQuestionsForRoom('tidak-ada', false, false)
    expect(result).toEqual([])
  })
})

describe('finishLiveAssessmentAttempt', () => {
  it('reuse gradeAndFinalizeAttempt (M1) apa adanya, lalu beri XP/streak/activity — TANPA QuizResult', async () => {
    vi.mocked(prisma.assessmentAttempt.findUniqueOrThrow).mockResolvedValue({
      id: 'att-1',
      assessmentId: 'a1',
    } as never)
    vi.mocked(prisma.assessmentAnswer.findMany).mockResolvedValue([
      { id: 'aa1', attemptId: 'att-1', questionId: 'q1', answer: 'Jakarta', question: Q1 },
      { id: 'aa2', attemptId: 'att-1', questionId: 'q2', answer: 'Salah', question: Q2 },
    ] as never)
    vi.mocked(prisma.assessmentQuestion.findMany).mockResolvedValue([
      { questionId: 'q1', points: null },
      { questionId: 'q2', points: null },
    ] as never)

    const result = await finishLiveAssessmentAttempt('user-1', 'att-1', 'Alice')

    // q1 benar (10 poin), q2 salah -> total 10 — logika grading M1 dipakai apa adanya.
    expect(prisma.assessmentAnswer.update).toHaveBeenCalledWith({
      where: { id: 'aa1' },
      data: { isCorrect: true, pointsAwarded: 10 },
    })
    expect(prisma.assessmentAttempt.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'att-1' },
        data: expect.objectContaining({ status: 'SUBMITTED', score: 10 }),
      })
    )

    expect(awardXp).toHaveBeenCalledWith('user-1', 'QUIZ_COMPLETED', 20)
    expect(recordDailyActivity).toHaveBeenCalledWith('user-1')
    expect(recordActivity).toHaveBeenCalledWith(
      'user-1',
      'QUIZ_PLAYED',
      expect.stringContaining('Alice')
    )
    expect(result).toEqual({ score: 10, totalXp: 120, currentStreak: 3 })
    // Sengaja TIDAK membuat QuizResult (beda dari finishQuizAttemptForUser) —
    // assessmentId bukan Quiz.id asli, lihat lib/assessment.ts. Kalau kode
    // mencoba memanggilnya, test ini gagal duluan (prisma.quizResult undefined
    // di mock di atas), jadi tidak perlu assertion terpisah.
  })
})
