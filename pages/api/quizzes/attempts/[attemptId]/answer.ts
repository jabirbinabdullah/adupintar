import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { rateLimit } from '@/lib/rateLimit'
import { submitAnswerSchema } from '@/lib/schemas'
import { resolveCorrectAnswerText, validateTimeSpent } from '@/lib/quizEngine'
import { getAttemptQuestions } from '@/lib/quizAttempt'
import { isHeldByLiveSession, QUESTION_HELD_MESSAGE } from '@/lib/liveQuestions'
import { finishQuizAttemptForUser } from '@/lib/quizCompletion'
import { awardXp } from '@/lib/xp'
import { onDuelAttemptFinished } from '@/lib/duel'
import { generateHint } from '@/lib/ai'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { attemptId } = req.query
  if (typeof attemptId !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const rl = await rateLimit(`quiz-answer:${session.user.id}`, 30, 10)
  if (!rl.success) return res.status(429).json({ error: 'Terlalu cepat, coba lagi sebentar' })

  const parsed = submitAnswerSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message })

  const attempt = await prisma.quizAttempt.findUnique({ where: { id: attemptId } })
  if (!attempt) return res.status(404).json({ error: 'Attempt tidak ditemukan' })
  if (attempt.userId !== session.user.id) return res.status(403).json({ error: 'Akses ditolak' })
  if (attempt.status !== 'IN_PROGRESS') {
    return res.status(410).json({ error: 'Kuis ini sudah selesai' })
  }

  const questions = await getAttemptQuestions(attempt)
  const current = questions[attempt.currentQuestionIndex]
  if (!current) return res.status(410).json({ error: 'Kuis ini sudah selesai' })

  const existingAnswer = await prisma.quizAttemptAnswer.findUnique({
    where: { attemptId_questionId: { attemptId, questionId: current.id } },
  })
  if (!existingAnswer)
    return res.status(404).json({ error: 'Soal tidak ditemukan dalam attempt ini' })
  if (existingAnswer.answer !== null) {
    return res.status(409).json({ error: 'Soal ini sudah dijawab' })
  }

  // Balasan endpoint ini memuat kunci jawaban. Ditolak sebelum ada yang dicatat,
  // jadi soal yang sama bisa dijawab lagi setelah sesi live selesai.
  if (await isHeldByLiveSession([current.id])) {
    return res.status(423).json({ error: QUESTION_HELD_MESSAGE })
  }

  const question = await prisma.question.findUniqueOrThrow({ where: { id: current.id } })
  const correctText = resolveCorrectAnswerText(question)
  const isCorrect = parsed.data.answer === correctText
  const pointsAwarded = isCorrect ? current.points : 0
  const safeTimeSpent = validateTimeSpent(parsed.data.timeSpent)

  await prisma.$transaction([
    prisma.quizAttemptAnswer.update({
      where: { id: existingAnswer.id },
      data: {
        answer: parsed.data.answer,
        isCorrect,
        pointsAwarded,
        timeSpent: safeTimeSpent,
        answeredAt: new Date(),
      },
    }),
    prisma.question.update({
      where: { id: question.id },
      data: {
        timesAnswered: { increment: 1 },
        timesCorrect: { increment: isCorrect ? 1 : 0 },
      },
    }),
  ])

  let xpAwarded: number | undefined
  if (isCorrect) {
    xpAwarded = await awardXp(session.user.id, 'QUIZ_ANSWER_CORRECT', pointsAwarded)
  }

  // Hint AI (Fase 8.2) — opt-in, hanya digenerate saat jawaban salah. Gagal
  // generate tidak boleh menggagalkan flow jawab-soal utama.
  let hint: string | undefined
  if (!isCorrect) {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { aiInsightsEnabled: true },
    })
    if (user?.aiInsightsEnabled) {
      try {
        hint = await generateHint({
          questionContent: question.content,
          wrongAnswerGiven: parsed.data.answer,
          difficulty: question.difficulty,
        })
      } catch (err) {
        console.error('[ai hint] gagal generate:', err)
      }
    }
  }

  const nextIndex = attempt.currentQuestionIndex + 1
  const isLastQuestion = nextIndex >= questions.length

  if (!isLastQuestion) {
    await prisma.quizAttempt.update({
      where: { id: attemptId },
      data: { currentQuestionIndex: nextIndex },
    })
    return res.status(200).json({
      data: {
        correct: isCorrect,
        correctAnswer: correctText,
        explanation: question.explanation,
        hint,
        pointsAwarded,
        xpAwarded,
        next: questions[nextIndex],
        finished: false,
      },
    })
  }

  const scoreAgg = await prisma.quizAttemptAnswer.aggregate({
    where: { attemptId },
    _sum: { pointsAwarded: true },
  })
  const totalScore = scoreAgg._sum.pointsAwarded ?? 0

  const finishedAttempt = await prisma.quizAttempt.update({
    where: { id: attemptId },
    data: { status: 'FINISHED', finishedAt: new Date(), score: totalScore },
  })

  const { totalXp } = await finishQuizAttemptForUser({
    userId: session.user.id,
    quizId: attempt.quizId,
    score: totalScore,
    displayName: session.user.name,
    source: attempt.duelId ? 'DUEL' : 'SOLO',
  })

  if (attempt.duelId) {
    await onDuelAttemptFinished(attempt.duelId, finishedAttempt).catch(console.error)
  }

  return res.status(200).json({
    data: {
      correct: isCorrect,
      correctAnswer: correctText,
      explanation: question.explanation,
      hint,
      pointsAwarded,
      next: null,
      finished: true,
      totalScore,
      totalXp,
    },
  })
}
