import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/prisma', () => ({
  default: {
    quiz: { findUnique: vi.fn() },
  },
}))

import prisma from '@/lib/prisma'
import {
  flattenQuizStages,
  loadQuestionsFromDB,
  buildAttemptQuestions,
  seededShuffle,
  resolveCorrectAnswerText,
  validateTimeSpent,
  type QuizWithStages,
} from '@/lib/quizEngine'

function makeQuestion(overrides: Record<string, unknown> = {}) {
  return {
    id: 'q1',
    content: 'Konten soal',
    imageUrl: null,
    type: 'MULTIPLE_CHOICE',
    options: ['A', 'B', 'C'],
    correctAnswer: '0',
    explanation: 'Penjelasan',
    difficulty: 'EASY',
    ...overrides,
  }
}

function makeQuiz(
  stages: Array<{ pointsCorrect: number; pointsWrong: number; questions: unknown[] }>
) {
  return {
    id: 'quiz-1',
    shuffleQuestions: true,
    shuffleOptions: true,
    stages: stages.map((s) => ({
      pointsCorrect: s.pointsCorrect,
      pointsWrong: s.pointsWrong,
      questions: s.questions.map((question) => ({ question })),
    })),
  } as unknown as QuizWithStages & { shuffleQuestions: boolean; shuffleOptions: boolean }
}

describe('flattenQuizStages', () => {
  it('mengelompokkan soal per tahap sesuai urutan query, membawa pointsCorrect/pointsWrong', () => {
    const q1 = makeQuestion({ id: 'q1' })
    const q2 = makeQuestion({ id: 'q2' })
    const quiz = makeQuiz([
      { pointsCorrect: 10, pointsWrong: 0, questions: [q1] },
      { pointsCorrect: 20, pointsWrong: -5, questions: [q2] },
    ])

    const groups = flattenQuizStages(quiz)

    expect(groups).toHaveLength(2)
    expect(groups[0]).toMatchObject({ stagePointsCorrect: 10, stagePointsWrong: 0 })
    expect(groups[0].questions.map((q) => q.id)).toEqual(['q1'])
    expect(groups[1]).toMatchObject({ stagePointsCorrect: 20, stagePointsWrong: -5 })
    expect(groups[1].questions.map((q) => q.id)).toEqual(['q2'])
  })
})

describe('loadQuestionsFromDB', () => {
  beforeEach(() => vi.clearAllMocks())

  it('mengembalikan array kosong jika quiz tidak ditemukan', async () => {
    vi.mocked(prisma.quiz.findUnique).mockResolvedValue(null)
    const result = await loadQuestionsFromDB('missing', false, false)
    expect(result).toEqual([])
  })

  it('tanpa shuffle: urutan & opsi tidak berubah, timeLimit dari DIFFICULTY_TIME', async () => {
    const quiz = makeQuiz([
      {
        pointsCorrect: 15,
        pointsWrong: 0,
        questions: [
          makeQuestion({ id: 'q1', difficulty: 'EASY', options: ['A', 'B'], correctAnswer: '1' }),
          makeQuestion({
            id: 'q2',
            difficulty: 'HARD',
            type: 'TRUE_FALSE',
            options: ['Benar', 'Salah'],
          }),
        ],
      },
    ])
    vi.mocked(prisma.quiz.findUnique).mockResolvedValue(quiz as never)

    const result = await loadQuestionsFromDB('quiz-1', false, false)

    expect(result.map((r) => r.id)).toEqual(['q1', 'q2'])
    expect(result[0]).toMatchObject({
      options: ['A', 'B'],
      correctAnswer: '1',
      points: 15,
      timeLimit: 10, // EASY
    })
    expect(result[1]).toMatchObject({ timeLimit: 25 }) // HARD
  })

  it('shuffleOpts=true untuk MC: correctAnswer diremap ke index baru setelah diacak', async () => {
    const quiz = makeQuiz([
      {
        pointsCorrect: 10,
        pointsWrong: 0,
        questions: [
          makeQuestion({ id: 'q1', options: ['A', 'B', 'C', 'D'], correctAnswer: '2' }), // 'C' benar
        ],
      },
    ])
    vi.mocked(prisma.quiz.findUnique).mockResolvedValue(quiz as never)

    const result = await loadQuestionsFromDB('quiz-1', false, true)

    const newIdx = Number(result[0].correctAnswer)
    expect(result[0].options[newIdx]).toBe('C')
  })
})

describe('buildAttemptQuestions', () => {
  it('deterministik: attemptId yang sama menghasilkan urutan identik', () => {
    const questions = [
      makeQuestion({ id: 'q1' }),
      makeQuestion({ id: 'q2' }),
      makeQuestion({ id: 'q3' }),
      makeQuestion({ id: 'q4' }),
    ]
    const quiz = makeQuiz([{ pointsCorrect: 10, pointsWrong: 0, questions }])

    const first = buildAttemptQuestions('attempt-abc', quiz)
    const second = buildAttemptQuestions('attempt-abc', quiz)

    expect(first.map((q) => q.id)).toEqual(second.map((q) => q.id))
  })

  it('urutan soal sesuai seededShuffle dengan seed `${attemptId}:order:${stageIndex}`', () => {
    const questions = [
      makeQuestion({ id: 'q1' }),
      makeQuestion({ id: 'q2' }),
      makeQuestion({ id: 'q3' }),
      makeQuestion({ id: 'q4' }),
    ]
    const quiz = makeQuiz([{ pointsCorrect: 10, pointsWrong: 0, questions }])

    const result = buildAttemptQuestions('attempt-xyz', quiz)
    const expectedOrder = seededShuffle(questions, 'attempt-xyz:order:0')

    expect(result.map((q) => q.id)).toEqual(expectedOrder.map((q) => (q as { id: string }).id))
  })

  it('tidak menyertakan correctAnswer di hasil (aman dikirim ke client)', () => {
    const quiz = makeQuiz([{ pointsCorrect: 10, pointsWrong: 0, questions: [makeQuestion()] }])
    const result = buildAttemptQuestions('attempt-1', quiz)
    expect(result[0]).not.toHaveProperty('correctAnswer')
  })

  it('shuffleQuestions=false: urutan soal mengikuti urutan asli', () => {
    const questions = [makeQuestion({ id: 'q1' }), makeQuestion({ id: 'q2' })]
    const quiz = makeQuiz([{ pointsCorrect: 10, pointsWrong: 0, questions }])
    quiz.shuffleQuestions = false

    const result = buildAttemptQuestions('attempt-1', quiz)
    expect(result.map((q) => q.id)).toEqual(['q1', 'q2'])
  })

  it('points diambil dari stagePointsCorrect, bukan Question.points', () => {
    const quiz = makeQuiz([{ pointsCorrect: 25, pointsWrong: 0, questions: [makeQuestion()] }])
    const result = buildAttemptQuestions('attempt-1', quiz)
    expect(result[0].points).toBe(25)
  })
})

describe('resolveCorrectAnswerText', () => {
  it('MULTIPLE_CHOICE: resolusi index correctAnswer ke teks opsi', () => {
    const text = resolveCorrectAnswerText({ correctAnswer: '1', options: ['A', 'B', 'C'] })
    expect(text).toBe('B')
  })

  it('TRUE_FALSE: resolusi index ke teks opsi Benar/Salah', () => {
    const text = resolveCorrectAnswerText({ correctAnswer: '0', options: ['Benar', 'Salah'] })
    expect(text).toBe('Benar')
  })

  it('SHORT_ANSWER (tanpa options): fallback ke correctAnswer mentah', () => {
    const text = resolveCorrectAnswerText({ correctAnswer: 'Jakarta', options: null })
    expect(text).toBe('Jakarta')
  })
})

describe('validateTimeSpent', () => {
  it.each([
    [5, 5],
    [5.6, 6],
    [600, 600],
    [0.4, 0],
  ])('membulatkan nilai valid: %p -> %p', (input, expected) => {
    expect(validateTimeSpent(input)).toBe(expected)
  })

  it.each([[0], [-1], [601], [NaN], [Infinity], ['5'], [null], [undefined]])(
    'menolak nilai di luar rentang atau bukan number: %p',
    (input) => {
      expect(validateTimeSpent(input)).toBeNull()
    }
  )
})
