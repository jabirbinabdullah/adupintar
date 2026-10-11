import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/rateLimit', () => ({
  rateLimit: vi.fn().mockResolvedValue({ success: true, remaining: 10, resetAt: Date.now() }),
}))
vi.mock('@/lib/prisma', () => ({
  default: {
    quiz: { findUnique: vi.fn(), update: vi.fn() },
    quizRating: { upsert: vi.fn(), deleteMany: vi.fn(), aggregate: vi.fn() },
    $transaction: vi.fn(),
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import { rateLimit } from '@/lib/rateLimit'
import ratingHandler from '@/pages/api/quizzes/[quizId]/rating'

const makeReqRes = (method: string, query: Record<string, string>, body?: unknown) => {
  const req = { method, query, body: body ?? {} } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as NextApiResponse
  return { req, res }
}

const SESSION_USER = { id: 'user-1', role: 'USER' }
const PUBLIC_QUIZ = { isPublic: true, isFlagged: false }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: unknown) => {
    return (fn as (tx: typeof prisma) => unknown)(prisma)
  })
  vi.mocked(rateLimit).mockResolvedValue({ success: true, remaining: 10, resetAt: Date.now() })
  vi.mocked(prisma.quiz.findUnique).mockResolvedValue(PUBLIC_QUIZ as never)
  vi.mocked(prisma.quizRating.aggregate).mockResolvedValue({
    _avg: { rating: 4.5 },
    _count: { rating: 2 },
  } as never)
  vi.mocked(prisma.quiz.update).mockResolvedValue({ ratingAvg: 4.5, ratingCount: 2 } as never)
})

describe('PUT/DELETE /api/quizzes/[quizId]/rating', () => {
  it('menolak tanpa login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const { req, res } = makeReqRes('PUT', { quizId: 'quiz-1' }, { rating: 5 })
    await ratingHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('mengembalikan 404 untuk kuis privat', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.quiz.findUnique).mockResolvedValue({
      isPublic: false,
      isFlagged: false,
    } as never)
    const { req, res } = makeReqRes('PUT', { quizId: 'quiz-1' }, { rating: 5 })
    await ratingHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(404)
    expect(prisma.quizRating.upsert).not.toHaveBeenCalled()
  })

  it('mengembalikan 404 untuk kuis yang di-flag admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.quiz.findUnique).mockResolvedValue({
      isPublic: true,
      isFlagged: true,
    } as never)
    const { req, res } = makeReqRes('PUT', { quizId: 'quiz-1' }, { rating: 5 })
    await ratingHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(404)
  })

  it('menolak rating di luar rentang 1-5', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes('PUT', { quizId: 'quiz-1' }, { rating: 6 })
    await ratingHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(prisma.quizRating.upsert).not.toHaveBeenCalled()
  })

  it('mengembalikan 429 kalau rate limit terlampaui', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(rateLimit).mockResolvedValue({ success: false, remaining: 0, resetAt: Date.now() })
    const { req, res } = makeReqRes('PUT', { quizId: 'quiz-1' }, { rating: 5 })
    await ratingHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(429)
    expect(prisma.quizRating.upsert).not.toHaveBeenCalled()
  })

  it('upsert rating lalu recompute agregat dalam transaksi yang sama', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes('PUT', { quizId: 'quiz-1' }, { rating: 5, comment: 'Seru!' })
    await ratingHandler(req, res)

    expect(prisma.quizRating.upsert).toHaveBeenCalledWith({
      where: { quizId_userId: { quizId: 'quiz-1', userId: 'user-1' } },
      create: { quizId: 'quiz-1', userId: 'user-1', rating: 5, comment: 'Seru!' },
      update: { rating: 5, comment: 'Seru!' },
    })
    expect(prisma.quiz.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'quiz-1' },
        data: { ratingAvg: 4.5, ratingCount: 2 },
      })
    )
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ data: { ratingAvg: 4.5, ratingCount: 2 } })
  })

  it('DELETE menghapus rating milik user lalu recompute agregat', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes('DELETE', { quizId: 'quiz-1' })
    await ratingHandler(req, res)

    expect(prisma.quizRating.deleteMany).toHaveBeenCalledWith({
      where: { quizId: 'quiz-1', userId: 'user-1' },
    })
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it('menolak method yang tidak didukung', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes('GET', { quizId: 'quiz-1' })
    await ratingHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(405)
  })
})
