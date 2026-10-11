import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  default: {
    quiz: { update: vi.fn() },
    competition: { findFirst: vi.fn() },
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import quizHandler from '@/pages/api/admin/quizzes/[id]'

const makeReqRes = (method: string, query: Record<string, string>, body?: unknown) => {
  const req = { method, query, body: body ?? {} } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as NextApiResponse
  return { req, res }
}

const ADMIN_SESSION = { user: { id: 'admin-1', role: 'ADMIN' } }
const USER_SESSION = { user: { id: 'user-1', role: 'USER' } }

beforeEach(() => {
  vi.clearAllMocks()
})

describe('PATCH /api/admin/quizzes/[id] — toggle discovery (Fase 8.3)', () => {
  it('menolak non-admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue(USER_SESSION as never)
    const { req, res } = makeReqRes('PATCH', { id: 'quiz-1' }, { isPublic: true })
    await quizHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(prisma.quiz.update).not.toHaveBeenCalled()
  })

  it('admin bisa menandai kuis publik', async () => {
    vi.mocked(getServerSession).mockResolvedValue(ADMIN_SESSION as never)
    vi.mocked(prisma.quiz.update).mockResolvedValue({ id: 'quiz-1', isPublic: true } as never)
    const { req, res } = makeReqRes('PATCH', { id: 'quiz-1' }, { isPublic: true })
    await quizHandler(req, res)

    expect(prisma.quiz.update).toHaveBeenCalledWith({
      where: { id: 'quiz-1' },
      data: { isPublic: true },
    })
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it('admin bisa menandai editorsPick dan isFlagged sekaligus', async () => {
    vi.mocked(getServerSession).mockResolvedValue(ADMIN_SESSION as never)
    vi.mocked(prisma.quiz.update).mockResolvedValue({ id: 'quiz-1' } as never)
    const { req, res } = makeReqRes(
      'PATCH',
      { id: 'quiz-1' },
      { editorsPick: true, isFlagged: true }
    )
    await quizHandler(req, res)

    expect(prisma.quiz.update).toHaveBeenCalledWith({
      where: { id: 'quiz-1' },
      data: { editorsPick: true, isFlagged: true },
    })
    expect(res.status).toHaveBeenCalledWith(200)
  })
})
