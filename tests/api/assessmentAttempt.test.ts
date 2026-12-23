import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  default: {
    user: { findUnique: vi.fn() },
    assessment: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn() },
    assessmentAttempt: {
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    assessmentAnswer: {
      createMany: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    assessmentQuestion: { findMany: vi.fn() },
    $transaction: vi.fn(),
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import startHandler from '@/pages/api/assessments/[id]/attempts'
import answerHandler from '@/pages/api/assessments/attempts/[attemptId]/answers/[questionId]'
import submitHandler from '@/pages/api/assessments/attempts/[attemptId]/submit'

const makeReqRes = (method: string, query: Record<string, string> = {}, body?: unknown) => {
  const req = { method, query, body: body ?? {} } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as NextApiResponse
  return { req, res }
}

const SESSION_USER = { id: 'user-1', role: 'USER' }

const Q1 = {
  id: 'q1',
  content: 'Ibu kota Indonesia?',
  imageUrl: null,
  type: 'MULTIPLE_CHOICE',
  options: ['Jakarta', 'Bandung', 'Surabaya'],
  correctAnswer: '0',
  points: 10,
}
const Q2 = {
  id: 'q2',
  content: 'Matahari terbit dari timur',
  imageUrl: null,
  type: 'TRUE_FALSE',
  options: ['Benar', 'Salah'],
  correctAnswer: '0',
  points: 5,
}

function makeAssessment(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'a1',
    status: 'PUBLISHED',
    windowStart: new Date('2026-08-02T08:00:00.000Z'),
    windowEnd: new Date('2026-08-02T10:00:00.000Z'),
    durationMinutes: 30,
    shuffleQuestions: false,
    shuffleOptions: false,
    targets: [{ kelasId: 'k1' }],
    questions: [
      { order: 1, questionId: 'q1', question: Q1 },
      { order: 2, questionId: 'q2', question: Q2 },
    ],
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: unknown) => {
    return (fn as (tx: typeof prisma) => unknown)(prisma)
  })
  vi.setSystemTime(new Date('2026-08-02T09:00:00.000Z'))
})

describe('POST /api/assessments/[id]/attempts — mulai ujian', () => {
  it('mengembalikan 401 jika tidak login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const { req, res } = makeReqRes('POST', { id: 'a1' })
    await startHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('mengembalikan 404 jika kelas siswa tidak termasuk target', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ kelasId: 'k-lain' } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue(makeAssessment() as never)

    const { req, res } = makeReqRes('POST', { id: 'a1' })
    await startHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(404)
  })

  it('menolak jika jendela waktu belum dibuka', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ kelasId: 'k1' } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue(
      makeAssessment({ windowStart: new Date('2026-08-02T11:00:00.000Z') }) as never
    )

    const { req, res } = makeReqRes('POST', { id: 'a1' })
    await startHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('menolak jika jendela waktu sudah berakhir', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ kelasId: 'k1' } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue(
      makeAssessment({ windowEnd: new Date('2026-08-02T08:30:00.000Z') }) as never
    )

    const { req, res } = makeReqRes('POST', { id: 'a1' })
    await startHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('mengembalikan 409 jika sudah punya attempt', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ kelasId: 'k1' } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue(makeAssessment() as never)
    vi.mocked(prisma.assessmentAttempt.findUnique).mockResolvedValue({ id: 'att-1' } as never)

    const { req, res } = makeReqRes('POST', { id: 'a1' })
    await startHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(409)
    expect(prisma.assessmentAttempt.create).not.toHaveBeenCalled()
  })

  it('membuat attempt baru, expiresAt = now + durationMinutes, dan soal tanpa correctAnswer', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ kelasId: 'k1' } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue(makeAssessment() as never)
    vi.mocked(prisma.assessmentAttempt.findUnique).mockResolvedValue(null as never)
    vi.mocked(prisma.assessmentAttempt.create).mockResolvedValue({
      id: 'att-1',
      expiresAt: new Date('2026-08-02T09:30:00.000Z'),
    } as never)

    const { req, res } = makeReqRes('POST', { id: 'a1' })
    await startHandler(req, res)

    expect(prisma.assessmentAnswer.createMany).toHaveBeenCalledWith({
      data: [
        { attemptId: 'att-1', questionId: 'q1' },
        { attemptId: 'att-1', questionId: 'q2' },
      ],
    })
    expect(res.status).toHaveBeenCalledWith(201)
    const payload = vi.mocked(res.json).mock.calls[0][0] as {
      data: { attemptId: string; expiresAt: Date; questions: { id: string; options: string[] }[] }
    }
    expect(payload.data.attemptId).toBe('att-1')
    expect(payload.data.questions).toHaveLength(2)
    expect(payload.data.questions[0]).not.toHaveProperty('correctAnswer')
    expect(payload.data.questions[0].options).toEqual(['Jakarta', 'Bandung', 'Surabaya'])
  })
})

describe('PATCH /api/assessments/attempts/[attemptId]/answers/[questionId] — autosave', () => {
  it('menolak dengan 410 jika waktu sudah habis (auto-finalisasi terjadi)', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.assessmentAttempt.findUnique).mockResolvedValue({
      id: 'att-1',
      assessmentId: 'a1',
      userId: 'user-1',
      status: 'IN_PROGRESS',
      expiresAt: new Date('2026-08-02T08:59:00.000Z'), // sudah lewat (now = 09:00)
    } as never)
    vi.mocked(prisma.assessmentAttempt.findUniqueOrThrow)
      .mockResolvedValueOnce({ id: 'att-1', assessmentId: 'a1', userId: 'user-1' } as never) // dipanggil gradeAndFinalizeAttempt
      .mockResolvedValueOnce({
        id: 'att-1',
        userId: 'user-1',
        status: 'AUTO_SUBMITTED',
      } as never) // hasil setelah update
    vi.mocked(prisma.assessmentAnswer.findMany).mockResolvedValue([] as never)
    vi.mocked(prisma.assessmentQuestion.findMany).mockResolvedValue([] as never)

    const { req, res } = makeReqRes(
      'PATCH',
      { attemptId: 'att-1', questionId: 'q1' },
      { answer: 'Jakarta' }
    )
    await answerHandler(req, res)

    expect(prisma.assessmentAttempt.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'AUTO_SUBMITTED' }) })
    )
    expect(res.status).toHaveBeenCalledWith(410)
    expect(prisma.assessmentAnswer.update).not.toHaveBeenCalled()
  })

  it('menyimpan jawaban ketika attempt masih berjalan', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.assessmentAttempt.findUnique).mockResolvedValue({
      id: 'att-1',
      assessmentId: 'a1',
      userId: 'user-1',
      status: 'IN_PROGRESS',
      expiresAt: new Date('2026-08-02T09:30:00.000Z'), // belum lewat
    } as never)
    vi.mocked(prisma.assessmentAnswer.update).mockResolvedValue({
      attemptId: 'att-1',
      questionId: 'q1',
      answer: 'Jakarta',
    } as never)

    const { req, res } = makeReqRes(
      'PATCH',
      { attemptId: 'att-1', questionId: 'q1' },
      { answer: 'Jakarta' }
    )
    await answerHandler(req, res)

    expect(prisma.assessmentAnswer.update).toHaveBeenCalledWith({
      where: { attemptId_questionId: { attemptId: 'att-1', questionId: 'q1' } },
      data: expect.objectContaining({ answer: 'Jakarta' }),
    })
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it('jawaban kosong menghapus jawaban (disimpan sebagai null)', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.assessmentAttempt.findUnique).mockResolvedValue({
      id: 'att-1',
      assessmentId: 'a1',
      userId: 'user-1',
      status: 'IN_PROGRESS',
      expiresAt: new Date('2026-08-02T09:30:00.000Z'),
    } as never)
    vi.mocked(prisma.assessmentAnswer.update).mockResolvedValue({ answer: null } as never)

    const { req, res } = makeReqRes(
      'PATCH',
      { attemptId: 'att-1', questionId: 'q1' },
      { answer: '   ' }
    )
    await answerHandler(req, res)

    expect(prisma.assessmentAnswer.update).toHaveBeenCalledWith({
      where: { attemptId_questionId: { attemptId: 'att-1', questionId: 'q1' } },
      data: expect.objectContaining({ answer: null }),
    })
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it('jawaban berisi disimpan apa adanya (tanpa trim) agar cocok dengan teks opsi', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.assessmentAttempt.findUnique).mockResolvedValue({
      id: 'att-1',
      assessmentId: 'a1',
      userId: 'user-1',
      status: 'IN_PROGRESS',
      expiresAt: new Date('2026-08-02T09:30:00.000Z'),
    } as never)
    vi.mocked(prisma.assessmentAnswer.update).mockResolvedValue({} as never)

    const { req, res } = makeReqRes(
      'PATCH',
      { attemptId: 'att-1', questionId: 'q1' },
      { answer: ' Jakarta ' }
    )
    await answerHandler(req, res)

    expect(prisma.assessmentAnswer.update).toHaveBeenCalledWith({
      where: { attemptId_questionId: { attemptId: 'att-1', questionId: 'q1' } },
      data: expect.objectContaining({ answer: ' Jakarta ' }),
    })
  })

  it('menolak jawaban lebih dari 500 karakter', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes(
      'PATCH',
      { attemptId: 'att-1', questionId: 'q1' },
      { answer: 'x'.repeat(501) }
    )
    await answerHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
    expect(prisma.assessmentAnswer.update).not.toHaveBeenCalled()
  })

  it('menolak akses jika attempt milik user lain', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.assessmentAttempt.findUnique).mockResolvedValue({
      id: 'att-1',
      assessmentId: 'a1',
      userId: 'user-lain',
      status: 'IN_PROGRESS',
      expiresAt: new Date('2026-08-02T09:30:00.000Z'),
    } as never)

    const { req, res } = makeReqRes(
      'PATCH',
      { attemptId: 'att-1', questionId: 'q1' },
      { answer: 'Jakarta' }
    )
    await answerHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(403)
  })
})

describe('POST /api/assessments/attempts/[attemptId]/submit — submit final', () => {
  it('menilai jawaban dan mengembalikan skor', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.assessmentAttempt.findUnique).mockResolvedValue({
      id: 'att-1',
      assessmentId: 'a1',
      userId: 'user-1',
      status: 'IN_PROGRESS',
      expiresAt: new Date('2026-08-02T09:30:00.000Z'), // belum lewat
    } as never)
    vi.mocked(prisma.assessmentAttempt.findUniqueOrThrow).mockResolvedValue({
      id: 'att-1',
      assessmentId: 'a1',
    } as never)
    vi.mocked(prisma.assessmentAnswer.findMany).mockResolvedValue([
      { id: 'aa1', attemptId: 'att-1', questionId: 'q1', answer: 'Jakarta', question: Q1 },
      { id: 'aa2', attemptId: 'att-1', questionId: 'q2', answer: 'Salah', question: Q2 },
    ] as never)
    vi.mocked(prisma.assessmentQuestion.findMany).mockResolvedValue([
      { questionId: 'q1', points: null, question: { points: 10 } },
      { questionId: 'q2', points: null, question: { points: 5 } },
    ] as never)
    vi.mocked(prisma.assessmentAnswer.count).mockResolvedValue(0 as never)

    const { req, res } = makeReqRes('POST', { attemptId: 'att-1' })
    await submitHandler(req, res)

    // q1 benar (10 poin), q2 salah (jawaban "Salah" vs benar "Benar") -> total 10
    expect(prisma.assessmentAnswer.update).toHaveBeenCalledWith({
      where: { id: 'aa1' },
      data: { isCorrect: true, pointsAwarded: 10 },
    })
    expect(prisma.assessmentAnswer.update).toHaveBeenCalledWith({
      where: { id: 'aa2' },
      data: { isCorrect: false, pointsAwarded: 0 },
    })
    expect(prisma.assessmentAttempt.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'SUBMITTED', score: 10 }) })
    )
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({
      data: { score: 10, status: 'SUBMITTED', maxScore: 15, needsManualGrading: false },
    })
  })

  it('menyisakan soal SHORT_ANSWER untuk dinilai manual (skor sementara)', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.assessmentAttempt.findUnique).mockResolvedValue({
      id: 'att-1',
      assessmentId: 'a1',
      userId: 'user-1',
      status: 'IN_PROGRESS',
      expiresAt: new Date('2026-08-02T09:30:00.000Z'),
    } as never)
    vi.mocked(prisma.assessmentAttempt.findUniqueOrThrow).mockResolvedValue({
      id: 'att-1',
      assessmentId: 'a1',
    } as never)
    const Q3 = { id: 'q3', type: 'SHORT_ANSWER', correctAnswer: 'Soekarno', points: 10 }
    vi.mocked(prisma.assessmentAnswer.findMany).mockResolvedValue([
      { id: 'aa1', attemptId: 'att-1', questionId: 'q1', answer: 'Jakarta', question: Q1 },
      { id: 'aa3', attemptId: 'att-1', questionId: 'q3', answer: 'Sukarno', question: Q3 },
    ] as never)
    vi.mocked(prisma.assessmentQuestion.findMany).mockResolvedValue([
      { questionId: 'q1', points: null, question: { points: 10 } },
      { questionId: 'q3', points: null, question: { points: 10 } },
    ] as never)
    vi.mocked(prisma.assessmentAnswer.count).mockResolvedValue(1 as never)

    const { req, res } = makeReqRes('POST', { attemptId: 'att-1' })
    await submitHandler(req, res)

    // q1 (MC) auto-graded, q3 (SHORT_ANSWER) dibiarkan null — tidak di-update sama sekali
    expect(prisma.assessmentAnswer.update).toHaveBeenCalledTimes(1)
    expect(prisma.assessmentAnswer.update).toHaveBeenCalledWith({
      where: { id: 'aa1' },
      data: { isCorrect: true, pointsAwarded: 10 },
    })
    expect(prisma.assessmentAttempt.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'SUBMITTED', score: 10 }) })
    )
    expect(res.json).toHaveBeenCalledWith({
      data: { score: 10, status: 'SUBMITTED', maxScore: 20, needsManualGrading: true },
    })
  })

  it('idempoten — mengembalikan hasil yang sudah ada jika sudah difinalisasi', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    vi.mocked(prisma.assessmentAttempt.findUnique).mockResolvedValue({
      id: 'att-1',
      assessmentId: 'a1',
      userId: 'user-1',
      status: 'SUBMITTED',
      score: 15,
      expiresAt: new Date('2026-08-02T09:30:00.000Z'),
    } as never)
    vi.mocked(prisma.assessmentQuestion.findMany).mockResolvedValue([
      { questionId: 'q1', points: null, question: { points: 15 } },
    ] as never)
    vi.mocked(prisma.assessmentAnswer.count).mockResolvedValue(0 as never)

    const { req, res } = makeReqRes('POST', { attemptId: 'att-1' })
    await submitHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({
      data: { score: 15, status: 'SUBMITTED', maxScore: 15, needsManualGrading: false },
    })
    expect(prisma.assessmentAnswer.update).not.toHaveBeenCalled()
  })
})
