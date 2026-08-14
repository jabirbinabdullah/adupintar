import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/prisma', () => ({
  default: { quizResult: { create: vi.fn().mockResolvedValue({ id: 'qr-1' }) } },
}))
vi.mock('@/lib/activity', () => ({ recordActivity: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/xp', () => ({ awardXp: vi.fn().mockResolvedValue(150) }))
vi.mock('@/lib/streak', () => ({
  recordDailyActivity: vi.fn().mockResolvedValue({ currentStreak: 3, isNewDay: true }),
}))
vi.mock('@/lib/achievements', () => ({
  evaluateAchievements: vi.fn().mockResolvedValue([]),
}))

import prisma from '@/lib/prisma'
import { recordActivity } from '@/lib/activity'
import { awardXp } from '@/lib/xp'
import { recordDailyActivity } from '@/lib/streak'
import { evaluateAchievements } from '@/lib/achievements'
import { finishQuizAttemptForUser } from '@/lib/quizCompletion'

describe('finishQuizAttemptForUser', () => {
  beforeEach(() => vi.clearAllMocks())

  it('menjalankan urutan QuizResult -> ActivityFeed -> XP -> Streak dengan argumen yang tepat', async () => {
    const result = await finishQuizAttemptForUser({
      userId: 'u1',
      quizId: 'quiz-1',
      score: 42,
      displayName: 'Budi',
      source: 'SOLO',
    })

    expect(prisma.quizResult.create).toHaveBeenCalledWith({
      data: { quizId: 'quiz-1', userId: 'u1', score: 42, source: 'SOLO' },
    })
    expect(recordActivity).toHaveBeenCalledWith(
      'u1',
      'QUIZ_PLAYED',
      'Budi menyelesaikan kuis dengan skor 42'
    )
    expect(awardXp).toHaveBeenCalledWith('u1', 'QUIZ_COMPLETED', 20)
    expect(recordDailyActivity).toHaveBeenCalledWith('u1')
    expect(evaluateAchievements).toHaveBeenCalledWith('u1')

    expect(result).toEqual({ totalXp: 150, currentStreak: 3 })
  })

  it.each([['LIVE'], ['SOLO'], ['DUEL']] as const)(
    'meneruskan source %s apa adanya ke QuizResult',
    async (source) => {
      await finishQuizAttemptForUser({
        userId: 'u1',
        quizId: 'quiz-1',
        score: 10,
        displayName: 'Budi',
        source,
      })
      expect(prisma.quizResult.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ source }) })
      )
    }
  )
})
