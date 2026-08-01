import type { Server as NetServer } from 'http'
import type { NextApiRequest, NextApiResponse } from 'next'
import { Server as ServerIO } from 'socket.io'
import { getToken } from 'next-auth/jwt'
import {
  getRoom,
  getOrCreateRoom,
  updateRoom,
  deleteRoom,
  type RoomQuestion,
} from '@/lib/roomStore'
import redis from '@/lib/redis'
import prisma from '@/lib/prisma'
import { recordActivity } from '@/lib/activity'
import { awardXp } from '@/lib/xp'
import { recordDailyActivity } from '@/lib/streak'

import type { Player } from '@/lib/roomStore'

export type NextApiResponseServerIO = NextApiResponse & {
  socket: {
    server: NetServer & { io: ServerIO }
  }
}

export const config = { api: { bodyParser: false } }

// Shuffle array (Fisher-Yates)
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const DIFFICULTY_TIME: Record<string, number> = { EASY: 10, MEDIUM: 15, HARD: 25 }

// Kirim soal ke client tanpa jawaban benar
const forClient = (q: RoomQuestion) => {
  const { correctAnswer, explanation, ...rest } = q
  void correctAnswer
  void explanation
  return rest
}

// Muat soal dari DB berdasarkan quizId — flatten semua tahap
async function loadQuestionsFromDB(
  quizId: string,
  shuffleQ: boolean,
  shuffleOpts: boolean
): Promise<RoomQuestion[]> {
  const quiz = await prisma.quiz.findUnique({
    where: { id: quizId },
    include: {
      stages: {
        orderBy: { order: 'asc' },
        include: {
          questions: {
            orderBy: { order: 'asc' },
            include: { question: true },
          },
        },
      },
    },
  })
  if (!quiz) return []

  // Flatten: urut per tahap, lalu per soal dalam tahap; bawa pointsCorrect dari stage
  const allItems = quiz.stages.flatMap((stage) => {
    const items = shuffleQ ? shuffle(stage.questions) : stage.questions
    return items.map((sq) => ({ sq, stagePointsCorrect: stage.pointsCorrect }))
  })

  return allItems.map(({ sq, stagePointsCorrect }) => {
    const q = sq.question
    let options = (q.options as string[] | null) ?? ['Benar', 'Salah']
    let correctAnswer = q.correctAnswer

    if (shuffleOpts && q.type === 'MULTIPLE_CHOICE' && options.length > 1) {
      const correctIdx = Number(q.correctAnswer)
      const correctText = options[correctIdx]
      const shuffled = shuffle(options)
      const newCorrectIdx = shuffled.indexOf(correctText)
      options = shuffled
      correctAnswer = String(newCorrectIdx)
    }

    const difficulty = q.difficulty as 'EASY' | 'MEDIUM' | 'HARD'
    return {
      id: q.id,
      content: q.content,
      type: q.type as 'MULTIPLE_CHOICE' | 'TRUE_FALSE',
      options,
      correctAnswer,
      points: stagePointsCorrect,
      imageUrl: q.imageUrl,
      explanation: q.explanation,
      difficulty,
      timeLimit: DIFFICULTY_TIME[difficulty] ?? 15,
    }
  })
}

async function resolveQuizMatch(
  matchId: string,
  scores: Record<string, number>,
  players: Player[]
) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      participant1: { include: { user: true } },
      participant2: { include: { user: true } },
    },
  })
  if (!match || match.status === 'FINISHED') return

  const getScore = (userId: string | null | undefined) => {
    if (!userId) return 0
    const player = players.find((p) => p.userId === userId)
    return player ? (scores[player.id] ?? 0) : 0
  }

  const score1 = getScore(match.participant1?.userId)
  const score2 = getScore(match.participant2?.userId)
  const winnerId =
    score1 > score2 ? match.participant1Id : score2 > score1 ? match.participant2Id : null // seri

  await prisma.match.update({
    where: { id: matchId },
    data: { status: 'FINISHED', score1, score2, winnerId },
  })
}

const ioHandler = (req: NextApiRequest, res: NextApiResponseServerIO) => {
  if (res.socket.server.io) {
    res.end()
    return
  }

  console.log('[socket.io] initialising server…')
  const io = new ServerIO(res.socket.server as NetServer, {
    path: '/api/socket',
    addTrailingSlash: false,
  })
  res.socket.server.io = io

  // Verifikasi session NextAuth pada handshake — simpan userId terverifikasi di socket.data
  io.use(async (socket, next) => {
    try {
      const token = await getToken({
        req: socket.request as unknown as NextApiRequest,
        secret: process.env.NEXTAUTH_SECRET!,
      })
      socket.data.userId = (token?.sub ?? null) as string | null
    } catch {
      socket.data.userId = null
    }
    next()
  })

  io.on('connection', (socket) => {
    let currentRoomId: string | null = null

    // ── join-room ─────────────────────────────────────────────────────────────
    socket.on(
      'join-room',
      async ({
        quizId,
        name,
        userId,
        matchId,
      }: {
        quizId: string
        name: string
        userId?: string
        matchId?: string
      }) => {
        currentRoomId = quizId
        socket.join(quizId)

        const room = await getOrCreateRoom(quizId)

        // Ambil timePerQuestion dari match/competition jika ini kuis turnamen
        if (matchId && !room.matchId) {
          const match = await prisma.match.findUnique({
            where: { id: matchId },
            include: { competition: true },
          })
          if (match) {
            room.matchId = matchId
            room.competitionId = match.competition.id
            room.timePerQuestion = match.competition.timePerQuestion
            await prisma.match.update({ where: { id: matchId }, data: { quizRoomId: quizId } })
          }
        }

        // Gunakan userId dari session terverifikasi — abaikan nilai dari client
        const verifiedUserId = (socket.data.userId as string | null | undefined) ?? undefined
        room.players.push({ id: socket.id, name, userId: verifiedUserId })
        room.scores[socket.id] = 0
        await updateRoom(quizId, () => room)

        io.to(quizId).emit('update-player-list', room.players)
      }
    )

    // ── join-spectator ────────────────────────────────────────────────────────
    socket.on('join-spectator', async ({ quizId, name }: { quizId: string; name?: string }) => {
      socket.data.isSpectator = true
      currentRoomId = quizId
      socket.join(quizId)
      socket.join(`spectator:${quizId}`)

      const room = await getOrCreateRoom(quizId)
      if (!room.spectators) room.spectators = []
      room.spectators.push({
        id: socket.id,
        userId: (socket.data.userId as string | undefined) ?? undefined,
        name,
      })
      await updateRoom(quizId, () => room)

      io.to(quizId).emit('update-spectator-count', room.spectators.length)

      // Kirim snapshot state saat ini ke spectator baru
      if (room.quizEnded) {
        socket.emit('quiz-finished', room.scores)
        socket.emit('update-player-list', room.players)
        socket.emit('update-scores', room.scores)
      } else if (room.questions && room.currentQuestionIndex >= 0) {
        socket.emit('quiz-started', {
          timePerQuestion: room.timePerQuestion ?? 30,
          totalQuestions: room.questions.length,
        })
        socket.emit('update-player-list', room.players)
        socket.emit('update-scores', room.scores)
        socket.emit('new-question', {
          ...forClient(room.questions[room.currentQuestionIndex]),
          index: room.currentQuestionIndex,
          total: room.questions.length,
        })
      } else {
        socket.emit('update-player-list', room.players)
      }
    })

    // ── start-quiz ────────────────────────────────────────────────────────────
    socket.on('start-quiz', async ({ quizId, quizDbId }: { quizId: string; quizDbId?: string }) => {
      if (socket.data.isSpectator) return
      const room = await getRoom(quizId)
      if (!room || room.quizEnded) return

      // Muat soal dari DB jika belum ada di room
      if (!room.questions || room.questions.length === 0) {
        const targetQuizId = quizDbId ?? quizId

        // Coba cari Quiz dari DB
        const quiz = await prisma.quiz.findUnique({ where: { id: targetQuizId } })
        if (!quiz) {
          socket.emit(
            'quiz-error',
            'Paket soal tidak ditemukan. Pastikan kompetisi sudah dikonfigurasi.'
          )
          return
        }

        const questions = await loadQuestionsFromDB(
          targetQuizId,
          quiz.shuffleQuestions,
          quiz.shuffleOptions
        )
        if (questions.length === 0) {
          socket.emit('quiz-error', 'Paket soal kosong. Tambahkan soal terlebih dahulu.')
          return
        }

        await updateRoom(quizId, (r) => {
          r.questions = questions
          r.currentQuestionIndex = 0
        })

        const updatedRoom = await getRoom(quizId)
        if (!updatedRoom?.questions) return

        io.to(quizId).emit('quiz-started', {
          timePerQuestion: room.timePerQuestion ?? 30,
          totalQuestions: questions.length,
        })
        io.to(quizId).emit('new-question', {
          ...forClient(updatedRoom.questions[0]),
          index: 0,
          total: questions.length,
        })
      } else {
        // Room sudah punya soal (rejoin)
        await updateRoom(quizId, (r) => {
          r.currentQuestionIndex = 0
        })
        io.to(quizId).emit('quiz-started', {
          timePerQuestion: room.timePerQuestion ?? 30,
          totalQuestions: room.questions.length,
        })
        io.to(quizId).emit('new-question', {
          ...forClient(room.questions[0]),
          index: 0,
          total: room.questions.length,
        })
      }
    })

    // ── submit-answer ─────────────────────────────────────────────────────────
    socket.on(
      'submit-answer',
      async ({
        quizId,
        answerIndex,
        timeSpent,
      }: {
        quizId: string
        answerIndex: number
        timeSpent?: number
      }) => {
        if (socket.data.isSpectator) return
        const room = await getRoom(quizId)
        if (!room || !room.questions || room.currentQuestionIndex === -1 || room.quizEnded) return

        // Cegah jawaban ganda — atomic Redis NX agar race condition tidak lolos
        const answerKey = `ans:${quizId}:q${room.currentQuestionIndex}:${socket.id}`
        const claimed = await redis.set(answerKey, '1', { nx: true, ex: 300 })
        if (!claimed) return

        const question = room.questions[room.currentQuestionIndex]
        const isCorrect = question.correctAnswer === String(answerIndex)

        await updateRoom(quizId, (r) => {
          if (!r.answeredInCurrent) r.answeredInCurrent = []
          r.answeredInCurrent.push(socket.id)
          if (isCorrect) {
            r.scores[socket.id] = (r.scores[socket.id] ?? 0) + question.points
          }
        })

        const updated = await getRoom(quizId)
        socket.emit('answer-result', {
          correct: isCorrect,
          correctAnswer: question.correctAnswer,
          explanation: question.explanation,
          yourScore: updated?.scores[socket.id] ?? 0,
          xpAwarded: isCorrect ? question.points : 0,
        })
        if (updated) {
          io.to(quizId).emit('update-scores', updated.scores)
        }

        // Catat jawaban ke DB secara async — tidak menunda respons ke client
        const userId = room.players.find((p) => p.id === socket.id)?.userId
        if (userId) {
          // Validasi timeSpent: harus integer positif dalam rentang wajar (1–600 dtk)
          const safeTimeSpent =
            typeof timeSpent === 'number' &&
            Number.isFinite(timeSpent) &&
            timeSpent > 0 &&
            timeSpent <= 600
              ? Math.round(timeSpent)
              : null

          prisma
            .$transaction([
              prisma.questionAnswer.create({
                data: {
                  questionId: question.id,
                  userId,
                  competitionId: room.competitionId ?? null,
                  isCorrect,
                  timeSpent: safeTimeSpent,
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
            .catch((err: unknown) => console.error('[stats] gagal catat jawaban:', err))

          if (isCorrect) {
            awardXp(userId, 'QUIZ_ANSWER_CORRECT', question.points)
              .then((totalXp) => socket.emit('xp-total-update', { totalXp }))
              .catch((err: unknown) => console.error('[xp] gagal catat XP:', err))
          }
        }
      }
    )

    // ── next-question ─────────────────────────────────────────────────────────
    socket.on('next-question', async (quizId: string) => {
      if (socket.data.isSpectator) return
      const room = await getRoom(quizId)
      if (!room || !room.questions || room.quizEnded) return

      // Ungkap jawaban soal saat ini ke spectator sebelum advance
      const currentQ = room.questions[room.currentQuestionIndex]
      if (currentQ) {
        io.to(`spectator:${quizId}`).emit('question-reveal', {
          questionIndex: room.currentQuestionIndex,
          correctAnswer: currentQ.correctAnswer,
          explanation: currentQ.explanation,
        })
      }

      const nextIndex = room.currentQuestionIndex + 1
      if (nextIndex < room.questions.length) {
        await updateRoom(quizId, (r) => {
          r.currentQuestionIndex = nextIndex
          r.answeredInCurrent = []
        })
        const updatedRoom = await getRoom(quizId)
        if (updatedRoom?.questions) {
          io.to(quizId).emit('new-question', {
            ...forClient(updatedRoom.questions[nextIndex]),
            index: nextIndex,
            total: updatedRoom.questions.length,
          })
        }
      } else {
        // Kuis selesai
        await updateRoom(quizId, (r) => {
          r.quizEnded = true
        })
        io.to(quizId).emit('quiz-finished', room.scores)

        // Simpan QuizResult ke DB
        const savePromises = room.players
          .filter((p) => p.userId)
          .map((p) => {
            const score = room.scores[p.id] ?? 0
            // Simpan ke quizResult — gunakan ID Quiz yang sebenarnya jika tersedia dari matchId
            return Promise.all([
              prisma.quizResult.create({ data: { quizId, userId: p.userId!, score } }),
              recordActivity(
                p.userId!,
                'QUIZ_PLAYED',
                `${p.name} menyelesaikan kuis dengan skor ${score}`
              ),
              awardXp(p.userId!, 'QUIZ_COMPLETED', 20),
              recordDailyActivity(p.userId!),
            ])
          })
        await Promise.all(savePromises).catch(console.error)

        // Tentukan pemenang match turnamen
        if (room.matchId) {
          await resolveQuizMatch(room.matchId, room.scores, room.players).catch(console.error)
        }
      }
    })

    // ── join-user / leave-user ────────────────────────────────────────────────
    // Hanya izinkan berlangganan notifikasi milik sendiri
    socket.on('join-user', (userId: string) => {
      if (socket.data.userId === userId) socket.join(`user:${userId}`)
    })
    socket.on('leave-user', (userId: string) => {
      if (socket.data.userId === userId) socket.leave(`user:${userId}`)
    })

    // ── join-comp / leave-comp ────────────────────────────────────────────────
    // Hanya izinkan user yang sudah login
    socket.on('join-comp', (competitionId: string) => {
      if (socket.data.userId) socket.join(`comp:${competitionId}`)
    })
    socket.on('leave-comp', (competitionId: string) => {
      if (socket.data.userId) socket.leave(`comp:${competitionId}`)
    })

    // ── disconnect ────────────────────────────────────────────────────────────
    socket.on('disconnect', async () => {
      if (!currentRoomId) return
      const room = await getRoom(currentRoomId)
      if (!room) return

      if (socket.data.isSpectator) {
        room.spectators = (room.spectators ?? []).filter((s) => s.id !== socket.id)
        await updateRoom(currentRoomId, () => room)
        io.to(currentRoomId).emit('update-spectator-count', room.spectators.length)
        return
      }

      delete room.scores[socket.id]
      room.players = room.players.filter((p) => p.id !== socket.id)

      if (room.players.length === 0) {
        await deleteRoom(currentRoomId)
      } else {
        await updateRoom(currentRoomId, () => room)
        io.to(currentRoomId).emit('update-player-list', room.players)
        io.to(currentRoomId).emit('update-scores', room.scores)
      }
    })
  })

  res.end()
}

export default ioHandler
