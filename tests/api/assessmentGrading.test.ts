import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest } from 'next'
import type { NextApiResponseServerIO } from '@/pages/api/socket'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/notifications', () => ({
  createNotifications: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/lib/prisma', () => ({
  default: {
    assessment: { findUnique: vi.fn() },
    question: { findUniqueOrThrow: vi.fn() },
    assessmentQuestion: { findUnique: vi.fn() },
    assessmentAnswer: { findMany: vi.fn(), update: vi.fn() },
    assessmentAttempt: { update: vi.fn() },
    $transaction: vi.fn(),
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import { createNotifications } from '@/lib/notifications'
import gradeHandler from '@/pages/api/admin/assessments/[id]/questions/[questionId]/grade'

const makeReqRes = (method: string, query: Record<string, string> = {}, body?: unknown) => {
  const req = { method, query, body: body ?? {} } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    socket: { server: { io: undefined } },
  } as unknown as NextApiResponseServerIO
  return { req, res }
}

const SESSION_USER = { id: 'user-1', role: 'USER' }
const SESSION_ADMIN = { id: 'admin-1', role: 'ADMIN' }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: unknown) => {
    return (fn as (tx: typeof prisma) => unknown)(prisma)
  })
})

describe('PATCH /api/admin/assessments/[id]/questions/[questionId]/grade', () => {
  it('mengembalikan 401 jika tidak login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const { req, res } = makeReqRes('PATCH', { id: 'a1', questionId: 'q1' })
    await gradeHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('mengembalikan 403 jika bukan admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes('PATCH', { id: 'a1', questionId: 'q1' })
    await gradeHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('menolak body kosong', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    const { req, res } = makeReqRes('PATCH', { id: 'a1', questionId: 'q1' }, { grades: [] })
    await gradeHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('menolak jika poin melebihi maksimal soal', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({ title: 'Ujian Harian' } as never)
    vi.mocked(prisma.question.findUniqueOrThrow).mockResolvedValue({
      type: 'SHORT_ANSWER',
      points: 10,
    } as never)
    vi.mocked(prisma.assessmentQuestion.findUnique).mockResolvedValue({ points: null } as never)

    const { req, res } = makeReqRes(
      'PATCH',
      { id: 'a1', questionId: 'q1' },
      { grades: [{ attemptId: 'att-1', pointsAwarded: 99 }] }
    )
    await gradeHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
    expect(prisma.assessmentAnswer.update).not.toHaveBeenCalled()
    expect(createNotifications).not.toHaveBeenCalled()
  })

  it('menolak jika soal bukan SHORT_ANSWER', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({ title: 'Ujian Harian' } as never)
    vi.mocked(prisma.question.findUniqueOrThrow).mockResolvedValue({
      type: 'MULTIPLE_CHOICE',
      points: 10,
    } as never)
    vi.mocked(prisma.assessmentQuestion.findUnique).mockResolvedValue({ points: null } as never)

    const { req, res } = makeReqRes(
      'PATCH',
      { id: 'a1', questionId: 'q1' },
      { grades: [{ attemptId: 'att-1', pointsAwarded: 5 }] }
    )
    await gradeHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('menilai batch jawaban, update skor attempt, dan mengirim notifikasi', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({
      title: 'Ujian Harian Bab 3',
    } as never)
    vi.mocked(prisma.question.findUniqueOrThrow).mockResolvedValue({
      type: 'SHORT_ANSWER',
      points: 10,
    } as never)
    vi.mocked(prisma.assessmentQuestion.findUnique).mockResolvedValue({ points: null } as never)
    vi.mocked(prisma.assessmentAnswer.findMany)
      .mockResolvedValueOnce([
        { id: 'aa1', attemptId: 'att-1', answer: 'Sukarno' },
        { id: 'aa2', attemptId: 'att-2', answer: 'Soeharto' },
      ] as never) // cari jawaban per attemptId untuk soal ini
      .mockResolvedValueOnce([{ pointsAwarded: 10 }, { pointsAwarded: 3 }] as never) // recompute skor att-1
      .mockResolvedValueOnce([{ pointsAwarded: 3 }] as never) // recompute skor att-2
    vi.mocked(prisma.assessmentAttempt.update)
      .mockResolvedValueOnce({ userId: 'user-a' } as never)
      .mockResolvedValueOnce({ userId: 'user-b' } as never)

    const { req, res } = makeReqRes(
      'PATCH',
      { id: 'a1', questionId: 'q1' },
      {
        grades: [
          { attemptId: 'att-1', pointsAwarded: 10 },
          { attemptId: 'att-2', pointsAwarded: 3 },
        ],
      }
    )
    await gradeHandler(req, res)

    expect(prisma.assessmentAnswer.update).toHaveBeenCalledWith({
      where: { id: 'aa1' },
      data: { isCorrect: true, pointsAwarded: 10 },
    })
    expect(prisma.assessmentAnswer.update).toHaveBeenCalledWith({
      where: { id: 'aa2' },
      data: { isCorrect: false, pointsAwarded: 3 },
    })
    expect(createNotifications).toHaveBeenCalledWith(
      ['user-a', 'user-b'],
      'ASSESSMENT_SCORE_UPDATED',
      expect.stringContaining('Ujian Harian Bab 3'),
      undefined,
      '/assessments/a1'
    )
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it('melewati jawaban yang tidak dijawab (answer null) tanpa error', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({ title: 'Ujian Harian' } as never)
    vi.mocked(prisma.question.findUniqueOrThrow).mockResolvedValue({
      type: 'SHORT_ANSWER',
      points: 10,
    } as never)
    vi.mocked(prisma.assessmentQuestion.findUnique).mockResolvedValue({ points: null } as never)
    vi.mocked(prisma.assessmentAnswer.findMany).mockResolvedValueOnce([
      { id: 'aa1', attemptId: 'att-1', answer: null },
    ] as never)

    const { req, res } = makeReqRes(
      'PATCH',
      { id: 'a1', questionId: 'q1' },
      { grades: [{ attemptId: 'att-1', pointsAwarded: 5 }] }
    )
    await gradeHandler(req, res)

    expect(prisma.assessmentAnswer.update).not.toHaveBeenCalled()
    expect(createNotifications).toHaveBeenCalledWith(
      [],
      'ASSESSMENT_SCORE_UPDATED',
      expect.any(String),
      undefined,
      '/assessments/a1'
    )
    expect(res.status).toHaveBeenCalledWith(200)
  })
})
