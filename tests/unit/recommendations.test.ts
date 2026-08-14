import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/prisma', () => ({
  default: {
    questionAnswer: { findMany: vi.fn() },
  },
}))

import prisma from '@/lib/prisma'
import { getPracticeRecommendations } from '@/lib/recommendations'

function answer(categoryId: string, isCorrect: boolean, name = categoryId) {
  return {
    isCorrect,
    question: {
      categoryId,
      category: { name, icon: '📚', color: '#6366f1' },
    },
  }
}

describe('getPracticeRecommendations', () => {
  beforeEach(() => vi.clearAllMocks())

  it('kosong jika user belum punya jawaban sama sekali', async () => {
    vi.mocked(prisma.questionAnswer.findMany).mockResolvedValue([])
    expect(await getPracticeRecommendations('u1')).toEqual([])
  })

  it('mengabaikan kategori dengan sample di bawah ambang batas (< 3)', async () => {
    vi.mocked(prisma.questionAnswer.findMany).mockResolvedValue([
      answer('cat-1', false),
      answer('cat-1', false),
    ] as never)

    expect(await getPracticeRecommendations('u1')).toEqual([])
  })

  it('mengabaikan kategori dengan wrongRate 0 meski sample cukup', async () => {
    vi.mocked(prisma.questionAnswer.findMany).mockResolvedValue([
      answer('cat-1', true),
      answer('cat-1', true),
      answer('cat-1', true),
    ] as never)

    expect(await getPracticeRecommendations('u1')).toEqual([])
  })

  it('mengurutkan kategori dari wrongRate tertinggi, membatasi ke 3 teratas', async () => {
    vi.mocked(prisma.questionAnswer.findMany).mockResolvedValue([
      // cat-low: 1/4 salah = 25%
      answer('cat-low', false),
      answer('cat-low', true),
      answer('cat-low', true),
      answer('cat-low', true),
      // cat-high: 3/3 salah = 100%
      answer('cat-high', false),
      answer('cat-high', false),
      answer('cat-high', false),
      // cat-mid: 2/4 salah = 50%
      answer('cat-mid', false),
      answer('cat-mid', false),
      answer('cat-mid', true),
      answer('cat-mid', true),
      // cat-4: 3/3 salah = 100% juga -- untuk memverifikasi slice(0,3)
      answer('cat-4', false),
      answer('cat-4', false),
      answer('cat-4', false),
    ] as never)

    const result = await getPracticeRecommendations('u1')

    expect(result).toHaveLength(3)
    expect(result[0].wrongRate).toBeGreaterThanOrEqual(result[1].wrongRate)
    expect(result[1].wrongRate).toBeGreaterThanOrEqual(result[2].wrongRate)
    expect(result.find((r) => r.categoryId === 'cat-low')).toBeUndefined()
    expect(result.map((r) => r.categoryId)).toContain('cat-mid')
  })

  it('menghitung wrongCount/totalCount/wrongRate dengan benar', async () => {
    vi.mocked(prisma.questionAnswer.findMany).mockResolvedValue([
      answer('cat-1', false, 'Sejarah'),
      answer('cat-1', false, 'Sejarah'),
      answer('cat-1', true, 'Sejarah'),
      answer('cat-1', true, 'Sejarah'),
    ] as never)

    const result = await getPracticeRecommendations('u1')

    expect(result).toEqual([
      {
        categoryId: 'cat-1',
        categoryName: 'Sejarah',
        icon: '📚',
        color: '#6366f1',
        wrongCount: 2,
        totalCount: 4,
        wrongRate: 0.5,
      },
    ])
  })
})
