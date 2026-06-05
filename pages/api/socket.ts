import type { Server as NetServer } from 'http'
import type { NextApiRequest, NextApiResponse } from 'next'
import { Server as ServerIO } from 'socket.io'
import { quizzes, type Question } from './quizzes'
import {
  getRoom,
  getOrCreateRoom,
  updateRoom,
  deleteRoom,
} from '@/lib/roomStore'
import prisma from '@/lib/prisma'
import { recordActivity } from '@/lib/activity'

import type { Player } from '@/lib/roomStore'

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

  // Temukan skor masing-masing peserta berdasarkan userId
  const getScore = (userId: string | null | undefined) => {
    if (!userId) return 0
    const player = players.find((p) => p.userId === userId)
    return player ? (scores[player.id] ?? 0) : 0
  }

  const score1 = getScore(match.participant1?.userId)
  const score2 = getScore(match.participant2?.userId)
  const winnerId =
    score1 > score2
      ? match.participant1Id
      : score2 > score1
        ? match.participant2Id
        : null // seri

  await prisma.match.update({
    where: { id: matchId },
    data: { status: 'FINISHED', score1, score2, winnerId },
  })
}

export type NextApiResponseServerIO = NextApiResponse & {
  socket: {
    server: NetServer & { io: ServerIO }
  }
}

export const config = { api: { bodyParser: false } }

// Strip the answer before sending a question to clients
const forClient = (q: Question) => {
  const { correctAnswer, ...rest } = q
  return rest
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

  io.on('connection', (socket) => {
    let currentRoomId: string | null = null

    // ── join-room ─────────────────────────────────────────────────────────────
    socket.on('join-room', async ({
      quizId, name, userId, matchId,
    }: { quizId: string; name: string; userId?: string; matchId?: string }) => {
      currentRoomId = quizId
      socket.join(quizId)

      const room = await getOrCreateRoom(quizId)

      // Kalau ini room kuis turnamen dan belum ada matchId, ambil dari DB
      if (matchId && !room.matchId) {
        const match = await prisma.match.findUnique({
          where: { id: matchId },
          include: { competition: true },
        })
        if (match) {
          room.matchId = matchId
          room.timePerQuestion = match.competition.timePerQuestion
          await prisma.match.update({ where: { id: matchId }, data: { quizRoomId: quizId } })
        }
      }

      room.players.push({ id: socket.id, name, userId })
      room.scores[socket.id] = 0
      await updateRoom(quizId, () => room)

      io.to(quizId).emit('update-player-list', room.players)
    })

    // ── start-quiz ────────────────────────────────────────────────────────────
    socket.on('start-quiz', async (quizId: string) => {
      const room = await getRoom(quizId)
      const quiz = quizzes.find((q) => q.id === quizId)
      if (!room || !quiz || room.quizEnded) return

      await updateRoom(quizId, (r) => { r.currentQuestionIndex = 0 })
      io.to(quizId).emit('quiz-started', { timePerQuestion: room.timePerQuestion ?? 30 })
      io.to(quizId).emit('new-question', forClient(quiz.questions[0]))
    })

    // ── submit-answer ─────────────────────────────────────────────────────────
    socket.on('submit-answer', async ({ quizId, answerIndex }: { quizId: string; answerIndex: number }) => {
      const room = await getRoom(quizId)
      const quiz = quizzes.find((q) => q.id === quizId)
      if (!room || !quiz || room.currentQuestionIndex === -1 || room.quizEnded) return

      const question = quiz.questions[room.currentQuestionIndex]
      // Simple dedup: only award points if current score is a multiple of 10
      if (room.scores[socket.id] % 10 !== 0) return

      if (question.correctAnswer === answerIndex) {
        room.scores[socket.id] += 10
        await updateRoom(quizId, (r) => { r.scores[socket.id] = room.scores[socket.id] })
        socket.emit('answer-result', { correct: true })
        io.to(quizId).emit('update-scores', room.scores)
      } else {
        socket.emit('answer-result', { correct: false })
      }
    })

    // ── next-question ─────────────────────────────────────────────────────────
    socket.on('next-question', async (quizId: string) => {
      const room = await getRoom(quizId)
      const quiz = quizzes.find((q) => q.id === quizId)
      if (!room || !quiz || room.quizEnded) return

      const nextIndex = room.currentQuestionIndex + 1
      if (nextIndex < quiz.questions.length) {
        await updateRoom(quizId, (r) => { r.currentQuestionIndex = nextIndex })
        io.to(quizId).emit('new-question', forClient(quiz.questions[nextIndex]))
      } else {
        await updateRoom(quizId, (r) => { r.quizEnded = true })
        io.to(quizId).emit('quiz-finished', room.scores)

        // Simpan hasil kuis ke database untuk semua pemain yang login
        const savePromises = room.players
          .filter((p) => p.userId)
          .map((p) => {
            const score = room.scores[p.id] ?? 0
            return Promise.all([
              prisma.quizResult.create({
                data: { quizId, userId: p.userId!, score },
              }),
              recordActivity(p.userId!, 'QUIZ_PLAYED', `${p.name} menyelesaikan kuis "${quizId}" dengan skor ${score}`),
            ])
          })
        await Promise.all(savePromises).catch(console.error)

        // Jika kuis adalah bagian dari turnamen, tentukan pemenang match otomatis
        if (room.matchId) {
          await resolveQuizMatch(room.matchId, room.scores, room.players).catch(console.error)
        }
      }
    })

    // ── join-user (notifikasi personal) ──────────────────────────────────────
    socket.on('join-user', (userId: string) => {
      socket.join(`user:${userId}`)
    })

    socket.on('leave-user', (userId: string) => {
      socket.leave(`user:${userId}`)
    })

    // ── join-comp / leave-comp ────────────────────────────────────────────────
    socket.on('join-comp', (competitionId: string) => {
      socket.join(`comp:${competitionId}`)
    })

    socket.on('leave-comp', (competitionId: string) => {
      socket.leave(`comp:${competitionId}`)
    })

    // ── disconnect ────────────────────────────────────────────────────────────
    socket.on('disconnect', async () => {
      if (!currentRoomId) return
      const room = await getRoom(currentRoomId)
      if (!room) return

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
