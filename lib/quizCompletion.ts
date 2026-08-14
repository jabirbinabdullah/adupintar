import prisma from './prisma'
import { recordActivity } from './activity'
import { awardXp } from './xp'
import { recordDailyActivity } from './streak'
import { evaluateAchievements } from './achievements'
import type { QuizResultSource } from '@prisma/client'

// Urutan langkah "kuis selesai untuk satu user" — dipakai identik oleh live
// (Socket.io), solo, dan duel supaya XP/streak/riwayat konsisten lintas mode.
export async function finishQuizAttemptForUser(params: {
  userId: string
  quizId: string
  score: number
  displayName: string
  source: QuizResultSource
}): Promise<{ totalXp: number; currentStreak: number }> {
  const { userId, quizId, score, displayName, source } = params

  await prisma.quizResult.create({ data: { quizId, userId, score, source } })
  await recordActivity(
    userId,
    'QUIZ_PLAYED',
    `${displayName} menyelesaikan kuis dengan skor ${score}`
  )
  const totalXp = await awardXp(userId, 'QUIZ_COMPLETED', 20)
  const { currentStreak } = await recordDailyActivity(userId)
  await evaluateAchievements(userId).catch((err: unknown) =>
    console.error('[achievement] gagal evaluasi:', err)
  )

  return { totalXp, currentStreak }
}
