import type { NextApiRequest } from 'next'
import type { Server as ServerIO } from 'socket.io'
import { getToken } from 'next-auth/jwt'
import { getRoom, getOrCreateRoom, updateRoom, deleteRoom } from '@/lib/roomStore'
import redis from '@/lib/redis'
import prisma from '@/lib/prisma'
import { loadQuestionsFromDB, forClient, validateTimeSpent } from '@/lib/quizEngine'
import { awardXp } from '@/lib/xp'
import { finishQuizAttemptForUser } from '@/lib/quizCompletion'

import type { Player, RoomQuestion } from '@/lib/roomStore'

// Grace period sebelum auto-advance server-side dijalankan, mengkompensasi
// latensi jaringan supaya jawaban yang dikirim tepat di batas waktu tidak
// keburu ditolak karena timer server sudah lebih dulu memindahkan soal.
const AUTO_ADVANCE_GRACE_MS = 2000

// Timer auto-advance per room — di-clear tiap kali soal baru di-broadcast atau
// room dibubarkan, supaya tidak ada timer nyasar dobel-advance.
const pendingAdvanceTimers = new Map<string, NodeJS.Timeout>()

function clearAutoAdvance(quizId: string) {
  const existing = pendingAdvanceTimers.get(quizId)
  if (existing) {
    clearTimeout(existing)
    pendingAdvanceTimers.delete(quizId)
  }
}

function scheduleAutoAdvance(
  io: ServerIO,
  quizId: string,
  questionIndex: number,
  timeLimit: number
) {
  clearAutoAdvance(quizId)
  const timer = setTimeout(
    async () => {
      pendingAdvanceTimers.delete(quizId)
      const room = await getRoom(quizId)
      // Kalau host sudah manual advance duluan, index sudah berubah — no-op.
      if (!room || room.quizEnded || room.currentQuestionIndex !== questionIndex) return

      // Room ditinggal semua orang (mis. race disconnect yang menyisakan
      // player "hantu" di state) — jangan terus auto-advance selamanya,
      // bersihkan saja supaya tidak jadi zombie room yang mengunci host baru.
      const stillConnected = room.players.some((p) => io.sockets.sockets.has(p.id))
      if (!stillConnected) {
        await deleteRoom(quizId)
        return
      }

      await advanceQuestion(io, quizId)
    },
    timeLimit * 1000 + AUTO_ADVANCE_GRACE_MS
  )
  pendingAdvanceTimers.set(quizId, timer)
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

// Pindah ke soal berikutnya (atau selesaikan kuis kalau sudah soal terakhir).
// Host-agnostic — dipanggil baik dari handler event 'next-question' (setelah
// lolos cek host) maupun dari auto-advance timer (tidak ada host yang memicu).
async function advanceQuestion(io: ServerIO, quizId: string) {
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
    const nextQ = room.questions[nextIndex]
    await updateRoom(quizId, (r) => {
      r.currentQuestionIndex = nextIndex
      r.answeredInCurrent = []
      r.questionDeadline = Date.now() + nextQ.timeLimit * 1000
    })
    io.to(quizId).emit('new-question', {
      ...forClient(nextQ),
      index: nextIndex,
      total: room.questions.length,
    })
    scheduleAutoAdvance(io, quizId, nextIndex, nextQ.timeLimit)
  } else {
    clearAutoAdvance(quizId)
    await updateRoom(quizId, (r) => {
      r.quizEnded = true
    })
    io.to(quizId).emit('quiz-finished', room.scores)

    // Simpan QuizResult ke DB — pakai Quiz.id asli (room.quizId) kalau room
    // ini match turnamen, karena room key-nya adalah Match.id, bukan Quiz.id.
    const savePromises = room.players
      .filter((p) => p.userId)
      .map((p) => {
        const score = room.scores[p.id] ?? 0
        return finishQuizAttemptForUser({
          userId: p.userId!,
          quizId: room.quizId ?? quizId,
          score,
          displayName: p.name,
          source: 'LIVE',
        })
      })
    await Promise.all(savePromises).catch(console.error)

    // Tentukan pemenang match turnamen
    if (room.matchId) {
      await resolveQuizMatch(room.matchId, room.scores, room.players).catch(console.error)
    }
  }
}

function broadcastFirstQuestion(
  io: ServerIO,
  quizId: string,
  question: RoomQuestion,
  totalQuestions: number
) {
  io.to(quizId).emit('new-question', {
    ...forClient(question),
    index: 0,
    total: totalQuestions,
  })
  scheduleAutoAdvance(io, quizId, 0, question.timeLimit)
}

export function registerQuizSocketHandlers(io: ServerIO) {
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
        matchId,
      }: {
        quizId: string
        name: string
        userId?: string // sengaja tidak dipakai — lihat verifiedUserId di bawah
        matchId?: string
      }) => {
        currentRoomId = quizId
        socket.join(quizId)

        const room = await getOrCreateRoom(quizId)

        // Ambil timePerQuestion & Quiz.id asli dari match/competition jika ini kuis turnamen
        // (room key = Match.id di jalur ini, bukan Quiz.id — lihat Room.quizId di roomStore.ts)
        if (matchId && !room.matchId) {
          const match = await prisma.match.findUnique({
            where: { id: matchId },
            include: { competition: true },
          })
          if (match) {
            room.matchId = matchId
            room.competitionId = match.competition.id
            room.timePerQuestion = match.competition.timePerQuestion
            room.quizId = match.competition.quizId ?? undefined
            await prisma.match.update({ where: { id: matchId }, data: { quizRoomId: quizId } })
          }
        }

        // Gunakan userId dari session terverifikasi — abaikan nilai dari client
        const verifiedUserId = (socket.data.userId as string | null | undefined) ?? undefined

        // Pemain pertama yang join jadi host — divalidasi server-side di start-quiz/next-question,
        // bukan cuma diasumsikan client dari urutan array seperti sebelumnya.
        if (room.players.length === 0) {
          room.hostSocketId = socket.id
        }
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
    // Diemit client sebagai string polos (bukan object) — signature ini HARUS
    // menerima string langsung, bukan destructure object, atau argumennya
    // selalu jadi undefined (lihat catatan bug di ROADMAP.md / plan M2 Slice A).
    socket.on('start-quiz', async (quizId: string) => {
      if (socket.data.isSpectator) return
      const room = await getRoom(quizId)
      if (!room || room.quizEnded) return
      if (room.hostSocketId !== socket.id) return

      // Muat soal dari DB jika belum ada di room
      if (!room.questions || room.questions.length === 0) {
        // Quiz.id asli: dari room.quizId (diisi join-room untuk match turnamen)
        // atau quizId itu sendiri (kuis standalone, bukan turnamen).
        const targetQuizId = room.quizId ?? quizId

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

        const firstQuestion = questions[0]
        await updateRoom(quizId, (r) => {
          r.questions = questions
          r.currentQuestionIndex = 0
          r.questionDeadline = Date.now() + firstQuestion.timeLimit * 1000
        })

        io.to(quizId).emit('quiz-started', {
          timePerQuestion: room.timePerQuestion ?? 30,
          totalQuestions: questions.length,
        })
        broadcastFirstQuestion(io, quizId, firstQuestion, questions.length)
      } else {
        // Room sudah punya soal (rejoin)
        const firstQuestion = room.questions[0]
        await updateRoom(quizId, (r) => {
          r.currentQuestionIndex = 0
          r.questionDeadline = Date.now() + firstQuestion.timeLimit * 1000
        })
        io.to(quizId).emit('quiz-started', {
          timePerQuestion: room.timePerQuestion ?? 30,
          totalQuestions: room.questions.length,
        })
        broadcastFirstQuestion(io, quizId, firstQuestion, room.questions.length)
      }
    })

    // ── submit-answer ─────────────────────────────────────────────────────────
    socket.on(
      'submit-answer',
      async ({
        quizId,
        answerIndex,
        timeSpent,
        questionIndex,
      }: {
        quizId: string
        answerIndex: number
        timeSpent?: number
        questionIndex: number
      }) => {
        if (socket.data.isSpectator) return
        const room = await getRoom(quizId)
        if (!room || !room.questions || room.currentQuestionIndex === -1 || room.quizEnded) return

        // Tolak jawaban yang nyasar ke soal yang sudah lewat (mis. terkirim
        // tepat saat server sudah advance ke soal berikutnya).
        if (questionIndex !== room.currentQuestionIndex) return

        // Tolak jawaban yang masuk setelah batas waktu soal ini berakhir —
        // sebelumnya timer murni kosmetik di client, sekarang server yang
        // jadi sumber kebenaran.
        if (room.questionDeadline && Date.now() > room.questionDeadline) return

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
          const safeTimeSpent = validateTimeSpent(timeSpent)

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
      if (room.hostSocketId !== socket.id) return

      await advanceQuestion(io, quizId)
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
        clearAutoAdvance(currentRoomId)
        await deleteRoom(currentRoomId)
      } else {
        // Kalau host yang disconnect, pemain berikutnya jadi host — konsisten
        // dengan client yang menurunkan status host dari urutan pertama di
        // update-player-list (lihat app/quiz/[quizId]/page.tsx).
        if (room.hostSocketId === socket.id) {
          room.hostSocketId = room.players[0].id
        }
        await updateRoom(currentRoomId, () => room)
        io.to(currentRoomId).emit('update-player-list', room.players)
        io.to(currentRoomId).emit('update-scores', room.scores)
      }
    })
  })
}
