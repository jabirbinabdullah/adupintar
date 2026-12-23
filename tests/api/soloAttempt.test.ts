import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/rateLimit', () => ({
  rateLimit: vi.fn().mockResolvedValue({ success: true, remaining: 10, resetAt: Date.now() }),
}))
vi.mock('@/lib/xp', () => ({ awardXp: vi.fn().mockResolvedValue(120) }))
vi.mock('@/lib/quizCompletion', () => ({
  finishQuizAttemptForUser: vi.fn().mockResolvedValue({ totalXp: 140, currentStreak: 2 }),
}))
vi.mock('@/lib/duel', () => ({ onDuelAttemptFinished: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/ai', () => ({ generateHint: vi.fn() }))
const { fakeRedisStore } = vi.hoisted(() => ({ fakeRedisStore: new Map<string, string>() }))
vi.mock('@/lib/redis', async () => {
  const { createFakeRedis } = await import('../helpers/fakeRedis')
  return { default: createFakeRedis(fakeRedisStore) }
})
vi.mock('@/lib/prisma', () => ({
  default: {
    quiz: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn() },
    quizAttempt: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    quizAttemptAnswer: {
      createMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
      aggregate: vi.fn(),
    },
    question: { findUniqueOrThrow: vi.fn(), update: vi.fn() },
    user: { findUnique: vi.fn() },
    $transaction: vi.fn(),
  },
}))

import { getServerSession } from 'next-auth'
import { registerLiveSession } from '@/lib/liveQuestions'
import { updateOrCreateRoom, type RoomQuestion } from '@/lib/roomStore'
import prisma from '@/lib/prisma'
import { rateLimit } from '@/lib/rateLimit'
import { finishQuizAttemptForUser } from '@/lib/quizCompletion'
import { awardXp } from '@/lib/xp'
import { onDuelAttemptFinished } from '@/lib/duel'
import { generateHint } from '@/lib/ai'
import startHandler from '@/pages/api/quizzes/[quizId]/attempts'
import getHandler from '@/pages/api/quizzes/attempts/[attemptId]/index'
import answerHandler from '@/pages/api/quizzes/attempts/[attemptId]/answer'

const makeReqRes = (method: string, query: Record<string, string> = {}, body?: unknown) => {
  const req = { method, query, body: body ?? {}, headers: {} } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as NextApiResponse
  return { req, res }
}

const SESSION_USER = { id: 'user-1', name: 'Budi', role: 'USER' }

const Q1 = {
  id: 'q1',
  content: 'Ibu kota Indonesia?',
  imageUrl: null,
  type: 'MULTIPLE_CHOICE',
  options: ['Jakarta', 'Bandung'],
  correctAnswer: '0',
  explanation: 'Jakarta adalah ibu kota',
  difficulty: 'EASY',
}
const Q2 = {
  id: 'q2',
  content: 'Matahari terbit dari timur',
  imageUrl: null,
  type: 'TRUE_FALSE',
  options: ['Benar', 'Salah'],
  correctAnswer: '0',
  explanation: null,
  difficulty: 'MEDIUM',
}

const QUIZ = {
  id: 'quiz-1',
  name: 'Kuis Umum',
  shuffleQuestions: false,
  shuffleOptions: false,
  stages: [
    {
      pointsCorrect: 10,
      pointsWrong: 0,
      questions: [{ question: Q1 }, { question: Q2 }],
    },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: unknown) => {
    if (Array.isArray(fn)) return Promise.all(fn)
    return (fn as (tx: typeof prisma) => unknown)(prisma)
  })
  vi.mocked(rateLimit).mockResolvedValue({ success: true, remaining: 10, resetAt: Date.now() })
})

describe('POST /api/quizzes/[quizId]/attempts', () => {
  it('menolak tanpa session', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const { req, res } = makeReqRes('POST', { quizId: 'quiz-1' })
    await startHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('menolak method selain POST', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes('GET', { quizId: 'quiz-1' })
    await startHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(405)
  })

  it('429 jika rate limit terlampaui', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(rateLimit).mockResolvedValue({ success: false, remaining: 0, resetAt: Date.now() })
    const { req, res } = makeReqRes('POST', { quizId: 'quiz-1' })
    await startHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(429)
  })

  it('404 jika kuis tidak ditemukan', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.quizAttempt.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.quiz.findUnique).mockResolvedValue(null)
    const { req, res } = makeReqRes('POST', { quizId: 'quiz-missing' })
    await startHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(404)
  })

  it('400 jika kuis belum ada soal', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.quizAttempt.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.quiz.findUnique).mockResolvedValue({ ...QUIZ, stages: [] } as never)
    const { req, res } = makeReqRes('POST', { quizId: 'quiz-1' })
    await startHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('membuat attempt baru + pre-create QuizAttemptAnswer per soal -> 201', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.quizAttempt.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.quiz.findUnique).mockResolvedValue(QUIZ as never)
    vi.mocked(prisma.quizAttempt.create).mockResolvedValue({ id: 'attempt-1' } as never)

    const { req, res } = makeReqRes('POST', { quizId: 'quiz-1' })
    await startHandler(req, res)

    expect(prisma.quizAttempt.create).toHaveBeenCalledWith({
      data: { userId: 'user-1', quizId: 'quiz-1', duelId: null },
    })
    expect(prisma.quizAttemptAnswer.createMany).toHaveBeenCalledWith({
      data: [
        { attemptId: 'attempt-1', questionId: 'q1' },
        { attemptId: 'attempt-1', questionId: 'q2' },
      ],
    })
    expect(res.status).toHaveBeenCalledWith(201)
    expect(res.json).toHaveBeenCalledWith({ data: { attemptId: 'attempt-1', resumed: false } })
  })

  it('mengembalikan attempt IN_PROGRESS yang sudah ada (idempoten) -> 200', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.quizAttempt.findFirst).mockResolvedValue({ id: 'attempt-existing' } as never)

    const { req, res } = makeReqRes('POST', { quizId: 'quiz-1' })
    await startHandler(req, res)

    expect(prisma.quiz.findUnique).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({
      data: { attemptId: 'attempt-existing', resumed: true },
    })
  })
})

describe('GET /api/quizzes/attempts/[attemptId]', () => {
  const ATTEMPT_IN_PROGRESS = {
    id: 'attempt-1',
    userId: 'user-1',
    quizId: 'quiz-1',
    status: 'IN_PROGRESS',
    currentQuestionIndex: 0,
    score: null,
    quiz: { name: 'Kuis Umum' },
  }

  it('403 jika bukan pemilik attempt', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.quizAttempt.findUnique).mockResolvedValue({
      ...ATTEMPT_IN_PROGRESS,
      userId: 'other-user',
    } as never)
    const { req, res } = makeReqRes('GET', { attemptId: 'attempt-1' })
    await getHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('mengembalikan soal saat ini tanpa correctAnswer', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.quizAttempt.findUnique).mockResolvedValue(ATTEMPT_IN_PROGRESS as never)
    vi.mocked(prisma.quizAttemptAnswer.count).mockResolvedValue(2 as never)
    vi.mocked(prisma.quizAttemptAnswer.aggregate).mockResolvedValue({
      _sum: { pointsAwarded: 10 },
    } as never)
    vi.mocked(prisma.quiz.findUniqueOrThrow).mockResolvedValue(QUIZ as never)

    const { req, res } = makeReqRes('GET', { attemptId: 'attempt-1' })
    await getHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    const payload = vi.mocked(res.json).mock.calls[0][0] as {
      data: { currentQuestion: { id: string }; attempt: { scoreSoFar: number } }
    }
    expect(payload.data.currentQuestion.id).toBe('q1')
    expect(payload.data.currentQuestion).not.toHaveProperty('correctAnswer')
    expect(payload.data.attempt.scoreSoFar).toBe(10)
  })

  it('currentQuestion null jika attempt sudah FINISHED', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.quizAttempt.findUnique).mockResolvedValue({
      ...ATTEMPT_IN_PROGRESS,
      status: 'FINISHED',
      score: 20,
    } as never)
    vi.mocked(prisma.quizAttemptAnswer.count).mockResolvedValue(2 as never)
    vi.mocked(prisma.quizAttemptAnswer.aggregate).mockResolvedValue({
      _sum: { pointsAwarded: 20 },
    } as never)

    const { req, res } = makeReqRes('GET', { attemptId: 'attempt-1' })
    await getHandler(req, res)

    const payload = vi.mocked(res.json).mock.calls[0][0] as { data: { currentQuestion: null } }
    expect(payload.data.currentQuestion).toBeNull()
    expect(prisma.quiz.findUniqueOrThrow).not.toHaveBeenCalled()
  })
})

describe('POST /api/quizzes/attempts/[attemptId]/answer', () => {
  const ATTEMPT = {
    id: 'attempt-1',
    userId: 'user-1',
    quizId: 'quiz-1',
    duelId: null as string | null,
    status: 'IN_PROGRESS',
    currentQuestionIndex: 0,
  }

  beforeEach(() => {
    vi.mocked(prisma.quiz.findUniqueOrThrow).mockResolvedValue(QUIZ as never)
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ aiInsightsEnabled: false } as never)
  })

  it('410 jika attempt sudah FINISHED', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.quizAttempt.findUnique).mockResolvedValue({
      ...ATTEMPT,
      status: 'FINISHED',
    } as never)
    const { req, res } = makeReqRes('POST', { attemptId: 'attempt-1' }, { answer: 'Jakarta' })
    await answerHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(410)
  })

  it('409 jika soal ini sudah dijawab sebelumnya', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.quizAttempt.findUnique).mockResolvedValue(ATTEMPT as never)
    vi.mocked(prisma.quizAttemptAnswer.findUnique).mockResolvedValue({
      id: 'ans-1',
      answer: 'Jakarta',
    } as never)
    const { req, res } = makeReqRes('POST', { attemptId: 'attempt-1' }, { answer: 'Jakarta' })
    await answerHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(409)
  })

  it('jawaban benar bukan soal terakhir: skor bertambah, index maju, belum finish', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.quizAttempt.findUnique).mockResolvedValue(ATTEMPT as never)
    vi.mocked(prisma.quizAttemptAnswer.findUnique).mockResolvedValue({
      id: 'ans-1',
      answer: null,
    } as never)
    vi.mocked(prisma.question.findUniqueOrThrow).mockResolvedValue(Q1 as never)

    const { req, res } = makeReqRes('POST', { attemptId: 'attempt-1' }, { answer: 'Jakarta' })
    await answerHandler(req, res)

    expect(prisma.quizAttemptAnswer.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ans-1' },
        data: expect.objectContaining({ answer: 'Jakarta', isCorrect: true, pointsAwarded: 10 }),
      })
    )
    expect(prisma.quizAttempt.update).toHaveBeenCalledWith({
      where: { id: 'attempt-1' },
      data: { currentQuestionIndex: 1 },
    })
    expect(finishQuizAttemptForUser).not.toHaveBeenCalled()

    const payload = vi.mocked(res.json).mock.calls[0][0] as {
      data: { correct: boolean; finished: boolean; next: { id: string } }
    }
    expect(payload.data.correct).toBe(true)
    expect(payload.data.finished).toBe(false)
    expect(payload.data.next.id).toBe('q2')
  })

  it('jawaban salah pada soal terakhir: finish attempt tanpa poin tambahan', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.quizAttempt.findUnique).mockResolvedValue({
      ...ATTEMPT,
      currentQuestionIndex: 1,
    } as never)
    vi.mocked(prisma.quizAttemptAnswer.findUnique).mockResolvedValue({
      id: 'ans-2',
      answer: null,
    } as never)
    vi.mocked(prisma.question.findUniqueOrThrow).mockResolvedValue(Q2 as never)
    vi.mocked(prisma.quizAttemptAnswer.aggregate).mockResolvedValue({
      _sum: { pointsAwarded: 10 },
    } as never)
    vi.mocked(prisma.quizAttempt.update).mockResolvedValue({
      id: 'attempt-1',
      userId: 'user-1',
      quizId: 'quiz-1',
      duelId: null,
    } as never)

    const { req, res } = makeReqRes('POST', { attemptId: 'attempt-1' }, { answer: 'Salah' })
    await answerHandler(req, res)

    expect(prisma.quizAttempt.update).toHaveBeenCalledWith({
      where: { id: 'attempt-1' },
      data: { status: 'FINISHED', finishedAt: expect.any(Date), score: 10 },
    })
    expect(finishQuizAttemptForUser).toHaveBeenCalledWith({
      userId: 'user-1',
      quizId: 'quiz-1',
      score: 10,
      displayName: 'Budi',
      source: 'SOLO',
    })
    expect(onDuelAttemptFinished).not.toHaveBeenCalled()

    const payload = vi.mocked(res.json).mock.calls[0][0] as {
      data: {
        finished: boolean
        correct: boolean
        totalScore: number
        totalXp: number
        hint?: string
      }
    }
    expect(payload.data.finished).toBe(true)
    expect(payload.data.correct).toBe(false)
    expect(payload.data.totalScore).toBe(10)
    expect(payload.data.totalXp).toBe(140)
    expect(generateHint).not.toHaveBeenCalled()
    expect(payload.data.hint).toBeUndefined()
  })

  it('jawaban salah + aiInsightsEnabled: menyertakan hint AI di respons', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.quizAttempt.findUnique).mockResolvedValue(ATTEMPT as never)
    vi.mocked(prisma.quizAttemptAnswer.findUnique).mockResolvedValue({
      id: 'ans-1',
      answer: null,
    } as never)
    vi.mocked(prisma.question.findUniqueOrThrow).mockResolvedValue(Q1 as never)
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ aiInsightsEnabled: true } as never)
    vi.mocked(generateHint).mockResolvedValue('Coba pikirkan ibu kota dari sisi sejarah.')

    const { req, res } = makeReqRes('POST', { attemptId: 'attempt-1' }, { answer: 'Bandung' })
    await answerHandler(req, res)

    expect(generateHint).toHaveBeenCalledWith({
      questionContent: Q1.content,
      wrongAnswerGiven: 'Bandung',
      difficulty: Q1.difficulty,
    })
    const payload = vi.mocked(res.json).mock.calls[0][0] as { data: { hint?: string } }
    expect(payload.data.hint).toBe('Coba pikirkan ibu kota dari sisi sejarah.')
  })

  it('jawaban salah + aiInsightsEnabled tapi generateHint gagal: tetap 200 tanpa hint', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.quizAttempt.findUnique).mockResolvedValue(ATTEMPT as never)
    vi.mocked(prisma.quizAttemptAnswer.findUnique).mockResolvedValue({
      id: 'ans-1',
      answer: null,
    } as never)
    vi.mocked(prisma.question.findUniqueOrThrow).mockResolvedValue(Q1 as never)
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ aiInsightsEnabled: true } as never)
    vi.mocked(generateHint).mockRejectedValue(new Error('DeepSeek down'))

    const { req, res } = makeReqRes('POST', { attemptId: 'attempt-1' }, { answer: 'Bandung' })
    await answerHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    const payload = vi.mocked(res.json).mock.calls[0][0] as { data: { hint?: string } }
    expect(payload.data.hint).toBeUndefined()
  })

  it('jawaban benar: tidak memanggil generateHint sama sekali', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.quizAttempt.findUnique).mockResolvedValue(ATTEMPT as never)
    vi.mocked(prisma.quizAttemptAnswer.findUnique).mockResolvedValue({
      id: 'ans-1',
      answer: null,
    } as never)
    vi.mocked(prisma.question.findUniqueOrThrow).mockResolvedValue(Q1 as never)

    const { req, res } = makeReqRes('POST', { attemptId: 'attempt-1' }, { answer: 'Jakarta' })
    await answerHandler(req, res)

    expect(generateHint).not.toHaveBeenCalled()
    expect(prisma.user.findUnique).not.toHaveBeenCalled()
  })

  it('attempt duel: finish memicu onDuelAttemptFinished dengan source DUEL', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.quizAttempt.findUnique).mockResolvedValue({
      ...ATTEMPT,
      duelId: 'duel-1',
      currentQuestionIndex: 1,
    } as never)
    vi.mocked(prisma.quizAttemptAnswer.findUnique).mockResolvedValue({
      id: 'ans-2',
      answer: null,
    } as never)
    vi.mocked(prisma.question.findUniqueOrThrow).mockResolvedValue(Q2 as never)
    vi.mocked(prisma.quizAttemptAnswer.aggregate).mockResolvedValue({
      _sum: { pointsAwarded: 10 },
    } as never)
    const finishedAttempt = {
      id: 'attempt-1',
      userId: 'user-1',
      quizId: 'quiz-1',
      duelId: 'duel-1',
    }
    vi.mocked(prisma.quizAttempt.update).mockResolvedValue(finishedAttempt as never)

    const { req, res } = makeReqRes('POST', { attemptId: 'attempt-1' }, { answer: 'Benar' })
    await answerHandler(req, res)

    expect(finishQuizAttemptForUser).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'DUEL' })
    )
    expect(onDuelAttemptFinished).toHaveBeenCalledWith('duel-1', finishedAttempt)
  })
})

// Sesi live yang sedang menampilkan soal pertama dari daftar `ids`
async function goLive(roomId: string, ids: string[]) {
  await updateOrCreateRoom(roomId, (r) => {
    r.sessionId = `sesi-${roomId}`
    r.currentQuestionIndex = 0
    r.questionDeadline = Date.now() + 30_000
    r.questions = ids.map((id) => ({ id }) as RoomQuestion)
  })
  await registerLiveSession(roomId, `sesi-${roomId}`)
}

describe('mode solo selagi soal dipakai sesi live', () => {
  beforeEach(() => {
    fakeRedisStore.clear()
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
  })

  it('tidak membuat attempt baru', async () => {
    await goLive('room-start', ['q2'])
    vi.mocked(prisma.quizAttempt.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.quiz.findUnique).mockResolvedValue(QUIZ as never)
    const { req, res } = makeReqRes('POST', { quizId: 'quiz-1' })

    await startHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(423)
    expect(prisma.quizAttempt.create).not.toHaveBeenCalled()
  })

  it('tidak membalas kunci dan tidak mencatat jawaban', async () => {
    await goLive('room-answer', ['q1'])
    vi.mocked(prisma.quizAttempt.findUnique).mockResolvedValue({
      id: 'attempt-1',
      userId: 'user-1',
      quizId: 'quiz-1',
      status: 'IN_PROGRESS',
      currentQuestionIndex: 0,
      duelId: null,
    } as never)
    vi.mocked(prisma.quiz.findUniqueOrThrow).mockResolvedValue(QUIZ as never)
    vi.mocked(prisma.quizAttemptAnswer.findUnique).mockResolvedValue({
      id: 'answer-1',
      answer: null,
    } as never)
    vi.mocked(prisma.question.findUniqueOrThrow).mockResolvedValue(Q1 as never)
    const { req, res } = makeReqRes('POST', { attemptId: 'attempt-1' }, { answer: 'Jakarta' })

    await answerHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(423)
    expect(JSON.stringify(vi.mocked(res.json).mock.calls)).not.toContain('correctAnswer')
    expect(prisma.quizAttemptAnswer.update).not.toHaveBeenCalled()
    expect(awardXp).not.toHaveBeenCalled()
  })
})
