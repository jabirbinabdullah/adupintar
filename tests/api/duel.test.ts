import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/rateLimit', () => ({
  rateLimit: vi.fn().mockResolvedValue({ success: true, remaining: 10, resetAt: Date.now() }),
}))
vi.mock('@/lib/notifications', () => ({
  createNotifications: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/lib/quizAttempt', () => ({
  createOrResumeAttempt: vi.fn(),
  QuizNotFoundError: class QuizNotFoundError extends Error {},
  QuizEmptyError: class QuizEmptyError extends Error {},
}))
vi.mock('@/lib/prisma', () => ({
  default: {
    user: { findUnique: vi.fn() },
    quiz: { findUnique: vi.fn() },
    follow: { findUnique: vi.fn() },
    duel: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn(), findMany: vi.fn() },
    quizAttempt: { findMany: vi.fn() },
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import { rateLimit } from '@/lib/rateLimit'
import { createNotifications } from '@/lib/notifications'
import { createOrResumeAttempt } from '@/lib/quizAttempt'
import { QuestionHeldError } from '@/lib/liveQuestions'
import duelsHandler from '@/pages/api/duels/index'
import acceptHandler from '@/pages/api/duels/[duelId]/accept'
import declineHandler from '@/pages/api/duels/[duelId]/decline'
import playHandler from '@/pages/api/duels/[duelId]/play'

const makeReqRes = (method: string, query: Record<string, string> = {}, body?: unknown) => {
  const req = { method, query, body: body ?? {}, headers: {} } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as NextApiResponse
  return { req, res }
}

const SESSION_USER = { id: 'challenger-1', name: 'Budi', role: 'USER' }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(rateLimit).mockResolvedValue({ success: true, remaining: 10, resetAt: Date.now() })
})

describe('POST /api/duels', () => {
  it('menolak menantang diri sendiri', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes('POST', {}, { opponentId: 'challenger-1', quizId: 'quiz-1' })
    await duelsHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('403 jika tidak saling follow', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 'opponent-1' } as never)
    vi.mocked(prisma.quiz.findUnique).mockResolvedValue({ id: 'quiz-1' } as never)
    vi.mocked(prisma.follow.findUnique).mockResolvedValue(null)

    const { req, res } = makeReqRes('POST', {}, { opponentId: 'opponent-1', quizId: 'quiz-1' })
    await duelsHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(prisma.duel.create).not.toHaveBeenCalled()
  })

  it('membuat Duel PENDING + notifikasi DUEL_CHALLENGED saat saling follow', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 'opponent-1' } as never)
    vi.mocked(prisma.quiz.findUnique).mockResolvedValue({ id: 'quiz-1' } as never)
    vi.mocked(prisma.follow.findUnique).mockResolvedValue({ id: 'follow-1' } as never)
    vi.mocked(prisma.duel.create).mockResolvedValue({ id: 'duel-1' } as never)

    const { req, res } = makeReqRes('POST', {}, { opponentId: 'opponent-1', quizId: 'quiz-1' })
    await duelsHandler(req, res)

    expect(prisma.duel.create).toHaveBeenCalledWith({
      data: { challengerId: 'challenger-1', opponentId: 'opponent-1', quizId: 'quiz-1' },
    })
    expect(createNotifications).toHaveBeenCalledWith(
      ['opponent-1'],
      'DUEL_CHALLENGED',
      expect.stringContaining('Budi'),
      undefined,
      '/duel/duel-1'
    )
    expect(res.status).toHaveBeenCalledWith(201)
  })
})

describe('POST /api/duels/[duelId]/accept', () => {
  it('403 jika bukan opponent', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.duel.findUnique).mockResolvedValue({
      id: 'duel-1',
      opponentId: 'someone-else',
      challengerId: 'x',
      status: 'PENDING',
    } as never)
    const { req, res } = makeReqRes('POST', { duelId: 'duel-1' })
    await acceptHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('400 jika status bukan PENDING', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.duel.findUnique).mockResolvedValue({
      id: 'duel-1',
      opponentId: 'challenger-1',
      challengerId: 'x',
      status: 'ACTIVE',
    } as never)
    const { req, res } = makeReqRes('POST', { duelId: 'duel-1' })
    await acceptHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('menerima tantangan -> ACTIVE + notifikasi DUEL_YOUR_TURN ke challenger', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.duel.findUnique).mockResolvedValue({
      id: 'duel-1',
      opponentId: 'challenger-1',
      challengerId: 'orig-challenger',
      status: 'PENDING',
    } as never)

    const { req, res } = makeReqRes('POST', { duelId: 'duel-1' })
    await acceptHandler(req, res)

    expect(prisma.duel.update).toHaveBeenCalledWith({
      where: { id: 'duel-1' },
      data: { status: 'ACTIVE', respondedAt: expect.any(Date) },
    })
    expect(createNotifications).toHaveBeenCalledWith(
      ['orig-challenger'],
      'DUEL_YOUR_TURN',
      expect.any(String),
      undefined,
      '/duel/duel-1/play'
    )
    expect(res.status).toHaveBeenCalledWith(200)
  })
})

describe('POST /api/duels/[duelId]/decline', () => {
  it('menolak tantangan -> DECLINED + notifikasi DUEL_DECLINED ke challenger', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.duel.findUnique).mockResolvedValue({
      id: 'duel-1',
      opponentId: 'challenger-1',
      challengerId: 'orig-challenger',
      status: 'PENDING',
    } as never)

    const { req, res } = makeReqRes('POST', { duelId: 'duel-1' })
    await declineHandler(req, res)

    expect(prisma.duel.update).toHaveBeenCalledWith({
      where: { id: 'duel-1' },
      data: { status: 'DECLINED', respondedAt: expect.any(Date) },
    })
    expect(createNotifications).toHaveBeenCalledWith(
      ['orig-challenger'],
      'DUEL_DECLINED',
      expect.any(String),
      undefined,
      '/duel'
    )
  })
})

describe('POST /api/duels/[duelId]/play', () => {
  const DUEL_ACTIVE = {
    id: 'duel-1',
    challengerId: 'challenger-1',
    opponentId: 'opponent-1',
    quizId: 'quiz-1',
    status: 'ACTIVE',
  }

  it('403 jika bukan partisipan duel', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: 'stranger', name: 'X' } } as never)
    vi.mocked(prisma.duel.findUnique).mockResolvedValue(DUEL_ACTIVE as never)
    const { req, res } = makeReqRes('POST', { duelId: 'duel-1' })
    await playHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('403 opponent mencoba main sebelum challenger menyelesaikan giliran', async () => {
    vi.mocked(getServerSession).mockResolvedValue({
      user: { id: 'opponent-1', name: 'Ani' },
    } as never)
    vi.mocked(prisma.duel.findUnique).mockResolvedValue(DUEL_ACTIVE as never)
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([
      { userId: 'challenger-1', status: 'IN_PROGRESS' },
    ] as never)

    const { req, res } = makeReqRes('POST', { duelId: 'duel-1' })
    await playHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(createOrResumeAttempt).not.toHaveBeenCalled()
  })

  it('challenger boleh main duluan (giliran pertama)', async () => {
    vi.mocked(getServerSession).mockResolvedValue({
      user: { id: 'challenger-1', name: 'Budi' },
    } as never)
    vi.mocked(prisma.duel.findUnique).mockResolvedValue(DUEL_ACTIVE as never)
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([] as never)
    vi.mocked(createOrResumeAttempt).mockResolvedValue({
      attempt: { id: 'attempt-1' },
      resumed: false,
    } as never)

    const { req, res } = makeReqRes('POST', { duelId: 'duel-1' })
    await playHandler(req, res)

    expect(createOrResumeAttempt).toHaveBeenCalledWith('challenger-1', 'quiz-1', 'duel-1')
    expect(res.status).toHaveBeenCalledWith(201)
  })

  it('opponent boleh main setelah challenger FINISHED', async () => {
    vi.mocked(getServerSession).mockResolvedValue({
      user: { id: 'opponent-1', name: 'Ani' },
    } as never)
    vi.mocked(prisma.duel.findUnique).mockResolvedValue(DUEL_ACTIVE as never)
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([
      { userId: 'challenger-1', status: 'FINISHED' },
    ] as never)
    vi.mocked(createOrResumeAttempt).mockResolvedValue({
      attempt: { id: 'attempt-2' },
      resumed: false,
    } as never)

    const { req, res } = makeReqRes('POST', { duelId: 'duel-1' })
    await playHandler(req, res)

    expect(createOrResumeAttempt).toHaveBeenCalledWith('opponent-1', 'quiz-1', 'duel-1')
    expect(res.status).toHaveBeenCalledWith(201)
  })

  it('409 jika pemanggil sudah menyelesaikan giliurannya sendiri', async () => {
    vi.mocked(getServerSession).mockResolvedValue({
      user: { id: 'challenger-1', name: 'Budi' },
    } as never)
    vi.mocked(prisma.duel.findUnique).mockResolvedValue(DUEL_ACTIVE as never)
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([
      { userId: 'challenger-1', status: 'FINISHED' },
    ] as never)

    const { req, res } = makeReqRes('POST', { duelId: 'duel-1' })
    await playHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(409)
  })
})

describe('POST /api/duels/[duelId]/play selagi soal dipakai sesi live', () => {
  it('membalas 423 dengan pesan, bukan error server', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.duel.findUnique).mockResolvedValue({
      id: 'duel-1',
      quizId: 'quiz-1',
      challengerId: 'challenger-1',
      opponentId: 'opponent-1',
      status: 'ACTIVE',
    } as never)
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([])
    vi.mocked(createOrResumeAttempt).mockRejectedValue(new QuestionHeldError())
    const { req, res } = makeReqRes('POST', { duelId: 'duel-1' })

    await playHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(423)
  })
})
