import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Prisma } from '@prisma/client'

vi.mock('@/lib/prisma', () => ({
  default: {
    quizAttempt: { findFirst: vi.fn(), create: vi.fn() },
    quizAttemptAnswer: { createMany: vi.fn() },
    quiz: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn() },
    $transaction: vi.fn(),
  },
}))

vi.mock('@/lib/redis', async () => {
  const { createFakeRedis } = await import('../helpers/fakeRedis')
  return { default: createFakeRedis() }
})

import prisma from '@/lib/prisma'
import { createOrResumeAttempt, QuizNotFoundError, QuizEmptyError } from '@/lib/quizAttempt'

const QUIZ = {
  id: 'quiz-1',
  shuffleQuestions: false,
  shuffleOptions: false,
  stages: [
    {
      pointsCorrect: 10,
      pointsWrong: 0,
      questions: [
        {
          question: {
            id: 'q1',
            content: 'Q1',
            imageUrl: null,
            type: 'MULTIPLE_CHOICE',
            options: ['A', 'B'],
            correctAnswer: '0',
            difficulty: 'EASY',
          },
        },
      ],
    },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: unknown) => {
    return (fn as (tx: typeof prisma) => unknown)(prisma)
  })
})

describe('createOrResumeAttempt', () => {
  it('mengembalikan attempt IN_PROGRESS yang sudah ada tanpa membuat quiz lookup', async () => {
    vi.mocked(prisma.quizAttempt.findFirst).mockResolvedValue({ id: 'existing' } as never)
    const result = await createOrResumeAttempt('u1', 'quiz-1')
    expect(result).toEqual({ attempt: { id: 'existing' }, resumed: true })
    expect(prisma.quiz.findUnique).not.toHaveBeenCalled()
  })

  it('melempar QuizNotFoundError jika kuis tidak ada', async () => {
    vi.mocked(prisma.quizAttempt.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.quiz.findUnique).mockResolvedValue(null)
    await expect(createOrResumeAttempt('u1', 'quiz-missing')).rejects.toThrow(QuizNotFoundError)
  })

  it('melempar QuizEmptyError jika kuis tidak punya soal', async () => {
    vi.mocked(prisma.quizAttempt.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.quiz.findUnique).mockResolvedValue({ ...QUIZ, stages: [] } as never)
    await expect(createOrResumeAttempt('u1', 'quiz-1')).rejects.toThrow(QuizEmptyError)
  })

  it('membuat attempt baru dengan duelId null untuk solo', async () => {
    vi.mocked(prisma.quizAttempt.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.quiz.findUnique).mockResolvedValue(QUIZ as never)
    vi.mocked(prisma.quizAttempt.create).mockResolvedValue({ id: 'new-1' } as never)

    const result = await createOrResumeAttempt('u1', 'quiz-1')

    expect(prisma.quizAttempt.create).toHaveBeenCalledWith({
      data: { userId: 'u1', quizId: 'quiz-1', duelId: null },
    })
    expect(result).toEqual({ attempt: { id: 'new-1' }, resumed: false })
  })

  it('race dua create bersamaan untuk giliran duel: yang kalah re-fetch attempt pemenang, tidak error', async () => {
    vi.mocked(prisma.quizAttempt.findFirst)
      .mockResolvedValueOnce(null) // cek awal: belum ada
      .mockResolvedValueOnce({ id: 'winner-attempt' } as never) // re-fetch setelah race
    vi.mocked(prisma.quiz.findUnique).mockResolvedValue(QUIZ as never)

    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
    })
    vi.mocked(prisma.quizAttempt.create).mockRejectedValue(p2002)

    const result = await createOrResumeAttempt('u1', 'quiz-1', 'duel-1')

    expect(result).toEqual({ attempt: { id: 'winner-attempt' }, resumed: true })
  })

  it('error non-P2002 tetap dilempar apa adanya', async () => {
    vi.mocked(prisma.quizAttempt.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.quiz.findUnique).mockResolvedValue(QUIZ as never)
    vi.mocked(prisma.quizAttempt.create).mockRejectedValue(new Error('boom'))

    await expect(createOrResumeAttempt('u1', 'quiz-1', 'duel-1')).rejects.toThrow('boom')
  })
})
