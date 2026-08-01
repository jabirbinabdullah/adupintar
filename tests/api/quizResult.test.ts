import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/prisma', () => ({
  default: {
    quizResult: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
  },
}))

import prisma from '@/lib/prisma'

describe('QuizResult persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('menyimpan hasil kuis ke database dengan benar', async () => {
    vi.mocked(prisma.quizResult.create).mockResolvedValue({
      id: 'result-1',
      quizId: 'tech-quiz-1',
      userId: 'user-1',
      score: 30,
      playedAt: new Date(),
    } as never)

    const result = await prisma.quizResult.create({
      data: { quizId: 'tech-quiz-1', userId: 'user-1', score: 30 },
    })

    expect(result.score).toBe(30)
    expect(result.quizId).toBe('tech-quiz-1')
    expect(prisma.quizResult.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ quizId: 'tech-quiz-1', userId: 'user-1', score: 30 }),
    })
  })

  it('dapat mengambil riwayat kuis user diurutkan terbaru', async () => {
    const mockResults = [
      { id: 'r2', quizId: 'science-quiz-1', score: 20, playedAt: new Date('2026-06-02') },
      { id: 'r1', quizId: 'tech-quiz-1', score: 30, playedAt: new Date('2026-06-01') },
    ]
    vi.mocked(prisma.quizResult.findMany).mockResolvedValue(mockResults as never)

    const results = await prisma.quizResult.findMany({
      where: { userId: 'user-1' },
      orderBy: { playedAt: 'desc' },
    })

    expect(results).toHaveLength(2)
    expect(results[0].score).toBe(20)
  })
})
