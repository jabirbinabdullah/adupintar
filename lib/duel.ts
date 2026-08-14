import prisma from './prisma'
import { createNotifications } from './notifications'
import { evaluateAchievements } from './achievements'
import type { QuizAttempt, Duel } from '@prisma/client'

// Menentukan userId yang gilirannya sekarang: challenger main duluan, lalu
// opponent setelah attempt challenger FINISHED. Null kalau duel belum ACTIVE
// atau sudah FINISHED (tidak ada giliran lagi).
export function getDuelTurnUserId(
  duel: Pick<Duel, 'status' | 'challengerId' | 'opponentId'>,
  attempts: Pick<QuizAttempt, 'userId' | 'status'>[]
): string | null {
  if (duel.status !== 'ACTIVE') return null
  const challengerAttempt = attempts.find((a) => a.userId === duel.challengerId)
  if (!challengerAttempt || challengerAttempt.status !== 'FINISHED') return duel.challengerId
  const opponentAttempt = attempts.find((a) => a.userId === duel.opponentId)
  if (!opponentAttempt || opponentAttempt.status !== 'FINISHED') return duel.opponentId
  return null
}

// Cek follow mutual (dua arah) — syarat bisa menantang duel.
export async function isMutualFollow(userAId: string, userBId: string): Promise<boolean> {
  const [aFollowsB, bFollowsA] = await Promise.all([
    prisma.follow.findUnique({
      where: { followerId_followingId: { followerId: userAId, followingId: userBId } },
    }),
    prisma.follow.findUnique({
      where: { followerId_followingId: { followerId: userBId, followingId: userAId } },
    }),
  ])
  return !!aFollowsB && !!bFollowsA
}

export async function getDuelInboxForUser(userId: string) {
  const duels = await prisma.duel.findMany({
    where: { OR: [{ challengerId: userId }, { opponentId: userId }] },
    orderBy: { createdAt: 'desc' },
    include: {
      quiz: { select: { name: true } },
      challenger: { select: { id: true, name: true } },
      opponent: { select: { id: true, name: true } },
      attempts: { select: { userId: true, status: true, score: true } },
    },
  })

  const pendingChallenges = duels.filter((d) => d.status === 'PENDING' && d.opponentId === userId)
  const active = duels.filter((d) => d.status === 'ACTIVE')
  const myTurn = active.filter((d) => getDuelTurnUserId(d, d.attempts) === userId)
  const waitingOnOpponent = active.filter((d) => getDuelTurnUserId(d, d.attempts) !== userId)
  const finished = duels.filter((d) => d.status === 'FINISHED' || d.status === 'DECLINED')

  return { pendingChallenges, myTurn, waitingOnOpponent, finished }
}

// Dipanggil dari route submit-jawaban saat sebuah QuizAttempt milik Duel selesai.
// Giliran challenger selesai -> beri tahu opponent gilirannya. Giliran opponent
// selesai (keduanya sudah selesai) -> tentukan pemenang & beri tahu keduanya.
export async function onDuelAttemptFinished(
  duelId: string,
  finishedAttempt: QuizAttempt
): Promise<void> {
  const duel = await prisma.duel.findUnique({ where: { id: duelId } })
  if (!duel || duel.status !== 'ACTIVE') return

  if (finishedAttempt.userId === duel.challengerId) {
    await createNotifications(
      [duel.opponentId],
      'DUEL_YOUR_TURN',
      'Lawanmu sudah main duel ini. Giliranmu sekarang!',
      undefined,
      `/duel/${duelId}/play`
    )
    return
  }

  const attempts = await prisma.quizAttempt.findMany({ where: { duelId } })
  const challengerAttempt = attempts.find((a) => a.userId === duel.challengerId)
  const opponentAttempt = attempts.find((a) => a.userId === duel.opponentId)
  if (!challengerAttempt?.finishedAt || !opponentAttempt?.finishedAt) return

  const scoreChallenger = challengerAttempt.score ?? 0
  const scoreOpponent = opponentAttempt.score ?? 0
  const winnerId =
    scoreChallenger > scoreOpponent
      ? duel.challengerId
      : scoreOpponent > scoreChallenger
        ? duel.opponentId
        : null

  await prisma.duel.update({
    where: { id: duelId },
    data: { status: 'FINISHED', winnerId, finishedAt: new Date() },
  })

  await createNotifications(
    [duel.challengerId, duel.opponentId],
    'DUEL_FINISHED',
    'Duel selesai! Lihat hasil akhirnya.',
    undefined,
    `/duel/${duelId}`
  )

  // Dicek terpisah dari evaluateAchievements di finishQuizAttemptForUser —
  // saat itu winnerId belum ditentukan (baru diset di atas).
  if (winnerId) {
    await evaluateAchievements(winnerId).catch((err: unknown) =>
      console.error('[achievement] gagal evaluasi:', err)
    )
  }
}
