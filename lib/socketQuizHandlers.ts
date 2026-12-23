import { randomUUID } from 'crypto'
import type { NextApiRequest } from 'next'
import type { Server as ServerIO, Socket } from 'socket.io'
import { getToken } from 'next-auth/jwt'
import {
  getRoom,
  getOrCreateRoom,
  updateRoom,
  deleteRoom,
  deleteRoomIfEmpty,
  updateOrCreateRoom,
} from '@/lib/roomStore'
import redis from '@/lib/redis'
import prisma from '@/lib/prisma'
import { loadQuestionsFromDB, forClient, validateTimeSpent } from '@/lib/quizEngine'
import { awardXp } from '@/lib/xp'
import { finishQuizAttemptForUser } from '@/lib/quizCompletion'
import {
  assessmentHasShortAnswer,
  loadAssessmentQuestionsForRoom,
  finishLiveAssessmentAttempt,
} from '@/lib/assessment'
import { registerLiveSession } from '@/lib/liveQuestions'

import type { PendingAnswer, Player, Room, RoomQuestion } from '@/lib/roomStore'

// socket.request adalah raw http.IncomingMessage dari koneksi Socket.io
// (di-handle langsung oleh engine.io di atas net.Server, di luar request
// pipeline Next.js) — TIDAK pernah punya req.cookies yang biasanya di-set
// NextApiRequest. next-auth's getToken()/SessionStore cuma baca req.cookies
// (objek/Map), bukan header Cookie mentah, jadi butuh parsing manual di sini
// atau token selalu gagal ke-decode (selalu null) meski cookie-nya valid.
function parseCookieHeader(header: string): Record<string, string> {
  const cookies: Record<string, string> = {}
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    const name = part.slice(0, idx).trim()
    const value = part.slice(idx + 1).trim()
    if (!name) continue
    try {
      cookies[name] = decodeURIComponent(value)
    } catch {
      cookies[name] = value
    }
  }
  return cookies
}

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
        await persistAbandonedAnswers(io, room)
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

// ─── Sesi ujian live (Sekolah Fase 2 M2 Slice B) ─────────────────────────────
// Room-nya sama persis dengan room kuis biasa (state Redis ephemeral, key =
// Assessment.id), hasil per-siswa jadi permanen lewat AssessmentAttempt/
// AssessmentAnswer yang sudah ada dari Milestone 1 — lihat lib/assessment.ts.

// Pengecekan eligibility siswa — reuse persis pola POST /api/assessments/[id]/attempts:
// published, dalam jendela waktu, kelasnya termasuk target, belum pernah attempt.
async function checkStudentEligibleForLiveAssessment(
  assessmentId: string,
  userId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const [user, assessment] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { kelasId: true } }),
    prisma.assessment.findUnique({
      where: { id: assessmentId },
      include: { targets: { select: { kelasId: true } } },
    }),
  ])
  if (!assessment) return { ok: false, error: 'Ujian tidak ditemukan.' }

  const isTargeted = assessment.targets.some((t) => t.kelasId === user?.kelasId)
  if (assessment.status !== 'PUBLISHED' || !isTargeted) {
    return { ok: false, error: 'Ujian tidak ditemukan.' }
  }

  const now = new Date()
  if (now < assessment.windowStart) return { ok: false, error: 'Ujian belum dibuka.' }
  if (now > assessment.windowEnd) return { ok: false, error: 'Jendela waktu ujian sudah berakhir.' }

  const existing = await prisma.assessmentAttempt.findUnique({
    where: { assessmentId_userId: { assessmentId, userId } },
  })
  if (existing) return { ok: false, error: 'Kamu sudah punya attempt untuk ujian ini.' }

  if (await assessmentHasShortAnswer(assessmentId)) {
    return {
      ok: false,
      error: 'Ujian berisi soal Isian Singkat tidak bisa lewat sesi live. Pakai mode biasa.',
    }
  }

  return { ok: true }
}

// ID room dikirim client dan dipakai langsung sebagai nama room Socket.io, jadi
// harus string tanpa ':' — kalau tidak, client bisa menyusup ke namespace
// internal (`spectator:`, `user:`, `comp:`) lewat join-room/join-spectator.
function isValidRoomId(roomId: unknown): roomId is string {
  return typeof roomId === 'string' && !roomId.includes(':')
}

// Sesi ujian ditentukan dari data server (state room atau tabel Assessment),
// bukan dari ada/tidaknya assessmentId di payload client.
async function resolveAssessmentSession(
  roomId: string
): Promise<{ room: Room | null; assessmentId: string | null }> {
  const room = await getRoom(roomId)
  if (room?.assessmentId) return { room, assessmentId: room.assessmentId }
  const assessment = await prisma.assessment.findUnique({
    where: { id: roomId },
    select: { id: true },
  })
  return { room, assessmentId: assessment ? roomId : null }
}

type LoadedRoomQuestions =
  { questions: RoomQuestion[]; attemptByPlayerId: Map<string, string> } | { error: string }

async function loadQuestionsForQuizRoom(targetQuizId: string): Promise<LoadedRoomQuestions> {
  const quiz = await prisma.quiz.findUnique({ where: { id: targetQuizId } })
  if (!quiz) {
    return { error: 'Paket soal tidak ditemukan. Pastikan kompetisi sudah dikonfigurasi.' }
  }
  const questions = await loadQuestionsFromDB(
    targetQuizId,
    quiz.shuffleQuestions,
    quiz.shuffleOptions
  )
  if (questions.length === 0) {
    return { error: 'Paket soal kosong. Tambahkan soal terlebih dahulu.' }
  }
  return { questions, attemptByPlayerId: new Map() }
}

// Muat soal ujian + buat AssessmentAttempt/AssessmentAnswer placeholder untuk
// tiap siswa yang sudah join saat ini — identik dengan transaksi POST
// /api/assessments/[id]/attempts, cuma dijalankan sekali untuk seluruh room.
async function loadQuestionsForAssessmentRoom(
  assessmentId: string,
  players: Player[]
): Promise<LoadedRoomQuestions> {
  const assessment = await prisma.assessment.findUnique({ where: { id: assessmentId } })
  if (!assessment) return { error: 'Ujian tidak ditemukan.' }

  // Dicek lagi saat mulai (bukan cuma saat join): soal bisa berubah selagi siswa
  // menunggu di lobby, dan setelah titik ini attempt sudah terlanjur dibuat.
  if (await assessmentHasShortAnswer(assessmentId)) {
    return { error: 'Sesi live tidak bisa dimulai: ujian ini berisi soal Isian Singkat.' }
  }

  const questions = await loadAssessmentQuestionsForRoom(
    assessmentId,
    assessment.shuffleQuestions,
    assessment.shuffleOptions
  )
  if (questions.length === 0) return { error: 'Ujian ini belum punya soal.' }

  const expiresAt = new Date(Date.now() + assessment.durationMinutes * 60_000)
  const attemptByPlayerId = new Map<string, string>()
  for (const player of players) {
    if (!player.userId) continue
    try {
      const attempt = await prisma.$transaction(async (tx) => {
        const created = await tx.assessmentAttempt.create({
          data: { assessmentId, userId: player.userId!, expiresAt },
        })
        await tx.assessmentAnswer.createMany({
          data: questions.map((q) => ({ attemptId: created.id, questionId: q.id })),
        })
        return created
      })
      attemptByPlayerId.set(player.id, attempt.id)
    } catch (err) {
      console.error('[assessment-live] gagal buat attempt siswa:', err)
    }
  }
  return { questions, attemptByPlayerId }
}

// Identitas pemain untuk jawaban: akunnya, atau koneksinya kalau anonim.
const accountOf = (player: Player) => player.userId ?? player.id

// Catat jawaban soal yang sudah ditutup ke DB (statistik soal + XP pemain login).
// Pemain yang sudah keluar tetap dicatat; hanya skor di room yang tidak ada lagi.
async function persistAnswers(
  io: ServerIO,
  room: Room,
  question: RoomQuestion,
  answers: Record<string, PendingAnswer>
) {
  const writes = Object.values(answers).map(async ({ userId, isCorrect, timeSpent }) => {
    if (!userId) return

    const stats = prisma
      .$transaction([
        prisma.questionAnswer.create({
          data: {
            questionId: question.id,
            userId,
            competitionId: room.competitionId ?? null,
            isCorrect,
            timeSpent,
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

    const xp = isCorrect
      ? awardXp(userId, 'QUIZ_ANSWER_CORRECT', question.points)
          .then((totalXp) => {
            const player = room.players.find((p) => p.userId === userId)
            if (player) io.to(player.id).emit('xp-total-update', { totalXp })
          })
          .catch((err: unknown) => console.error('[xp] gagal catat XP:', err))
      : undefined

    await Promise.all([stats, xp])
  })
  await Promise.all(writes)
}

// Room yang dihapus karena ditinggal semua pemain: soalnya tidak akan pernah
// ditutup lewat advanceQuestion, jadi jawaban yang tertunda dicatat di sini.
async function persistAbandonedAnswers(io: ServerIO, room: Room) {
  const question = room.questions?.[room.currentQuestionIndex]
  if (question && room.pendingAnswers) {
    await persistAnswers(io, room, question, room.pendingAnswers)
  }
}

// Kabarkan hasil ke tiap penjawab. Hanya dipanggil SETELAH soal tertutup di store.
function sendAnswerResults(
  io: ServerIO,
  quizId: string,
  room: Room,
  questionIndex: number,
  question: RoomQuestion,
  answers: Record<string, PendingAnswer>
) {
  if (Object.keys(answers).length === 0) return
  for (const player of room.players) {
    const answer = answers[accountOf(player)]
    if (!answer) continue
    io.to(player.id).emit('answer-result', {
      questionIndex,
      correct: answer.isCorrect,
      correctAnswer: question.correctAnswer,
      explanation: question.explanation,
      yourScore: room.scores[player.id] ?? 0,
      xpAwarded: answer.isCorrect ? question.points : 0,
    })
  }
  io.to(quizId).emit('update-scores', room.scores)
}

// Pindah ke soal berikutnya (atau selesaikan kuis kalau sudah soal terakhir).
// Host-agnostic — dipanggil baik dari handler event 'next-question' (setelah
// lolos cek host) maupun dari auto-advance timer (tidak ada host yang memicu).
async function advanceQuestion(io: ServerIO, quizId: string) {
  const snapshot = await getRoom(quizId)
  if (!snapshot || !snapshot.questions || snapshot.quizEnded) return

  const closedIndex = snapshot.currentQuestionIndex
  const currentQ = snapshot.questions[closedIndex]
  const nextIndex = closedIndex + 1
  const nextQ = snapshot.questions[nextIndex]

  // Tutup soal secara atomik SEBELUM kunci atau hasil apa pun dikirim. Kalau ada
  // pemanggil lain yang sudah menutupnya (host + timer bersamaan), berhenti.
  let closedHere = false
  let answers: Record<string, PendingAnswer> = {}
  const room = await updateRoom(quizId, (r) => {
    closedHere = !r.quizEnded && r.currentQuestionIndex === closedIndex
    if (!closedHere) return
    answers = r.pendingAnswers ?? {}
    r.pendingAnswers = {}
    for (const player of r.players) {
      if (answers[accountOf(player)]?.isCorrect) {
        r.scores[player.id] = (r.scores[player.id] ?? 0) + currentQ.points
      }
    }
    if (nextQ) {
      r.currentQuestionIndex = nextIndex
      r.questionDeadline = Date.now() + nextQ.timeLimit * 1000
    } else {
      r.quizEnded = true
    }
  })
  if (!room || !closedHere) return

  sendAnswerResults(io, quizId, room, closedIndex, currentQ, answers)
  const persisted = persistAnswers(io, room, currentQ, answers)

  // Ungkap jawaban soal yang baru ditutup ke spectator
  io.to(`spectator:${quizId}`).emit('question-reveal', {
    questionIndex: closedIndex,
    correctAnswer: currentQ.correctAnswer,
    explanation: currentQ.explanation,
  })

  if (nextQ) {
    io.to(quizId).emit('new-question', {
      ...forClient(nextQ),
      index: nextIndex,
      total: snapshot.questions.length,
    })
    scheduleAutoAdvance(io, quizId, nextIndex, nextQ.timeLimit)
  } else {
    clearAutoAdvance(quizId)
    // XP per jawaban masuk dulu, supaya total XP di hasil akhir sudah lengkap.
    await persisted

    if (room.assessmentId) {
      // Ujian live: nilai & finalisasi tiap attempt (reuse gradeAndFinalizeAttempt
      // M1 lewat finishLiveAssessmentAttempt), kirim skor cuma ke pemiliknya
      // sendiri — bukan ranking seluruh kelas, konsisten dengan mode async yang
      // juga tidak pernah menunjukkan skor siswa lain.
      const finishPromises = room.players
        .filter((p) => p.userId && p.assessmentAttemptId)
        .map(async (p) => {
          const result = await finishLiveAssessmentAttempt(
            p.userId!,
            p.assessmentAttemptId!,
            p.name
          )
          io.to(p.id).emit('quiz-finished', {
            score: result.score,
            totalXp: result.totalXp,
            currentStreak: result.currentStreak,
          })
        })
      await Promise.all(finishPromises).catch(console.error)

      // Host cuma dapat ringkasan — rekap lengkap ada di halaman admin yang sudah ada.
      io.to(`spectator:${quizId}`).emit('quiz-finished', {
        participantCount: room.players.filter((p) => p.assessmentAttemptId).length,
      })
    } else {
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

// Kirim soal yang sedang berjalan ke koneksi pengganti — tanpa ini ganti tab di
// tengah kuis berakhir di lobby, padahal koneksi lama sudah dikeluarkan.
function sendRunningQuestion(socket: Socket, room: Room, account: string) {
  if (!room.questions?.length || room.currentQuestionIndex < 0 || room.quizEnded) return
  const question = room.questions[room.currentQuestionIndex]
  socket.emit('quiz-started', {
    timePerQuestion: room.timePerQuestion ?? 30,
    totalQuestions: room.questions.length,
  })
  socket.emit('new-question', {
    ...forClient(question),
    index: room.currentQuestionIndex,
    total: room.questions.length,
    timeLeft: room.questionDeadline
      ? Math.max(0, Math.ceil((room.questionDeadline - Date.now()) / 1000))
      : question.timeLimit,
    alreadyAnswered: Boolean(room.pendingAnswers?.[account]),
  })
}

export function registerQuizSocketHandlers(io: ServerIO) {
  // Verifikasi session NextAuth pada handshake — simpan userId terverifikasi di socket.data
  io.use(async (socket, next) => {
    try {
      const req = socket.request as unknown as NextApiRequest & { cookies: Record<string, string> }
      req.cookies = parseCookieHeader(req.headers.cookie ?? '')
      const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET! })
      socket.data.userId = (token?.sub ?? null) as string | null
      socket.data.role = (token?.role ?? null) as 'USER' | 'ADMIN' | null
    } catch {
      socket.data.userId = null
      socket.data.role = null
    }
    next()
  })

  io.on('connection', (socket) => {
    let currentRoomId: string | null = null

    // ── join-room ─────────────────────────────────────────────────────────────
    socket.on(
      'join-room',
      async (
        {
          quizId,
          name,
          matchId,
          assessmentId: claimedAssessmentId,
        }: {
          quizId: string
          name: string
          userId?: string // sengaja tidak dipakai — lihat verifiedUserId di bawah
          matchId?: string
          assessmentId?: string
        },
        ack?: (response: { quizRunning: boolean }) => void
      ) => {
        if (!isValidRoomId(quizId)) {
          socket.emit('quiz-error', 'ID room tidak valid.')
          return
        }

        // Gunakan userId dari session terverifikasi — abaikan nilai dari client
        const verifiedUserId = (socket.data.userId as string | null | undefined) ?? undefined

        // Room sesi ujian live — cek eligibility (published, jendela waktu,
        // target kelas, belum pernah attempt) SEBELUM join room sama sekali.
        // Reuse pola persis POST /api/assessments/[id]/attempts.
        const { room: existingRoom, assessmentId } = await resolveAssessmentSession(quizId)

        // Payload tidak boleh menjadikan room lain sebagai sesi ujian
        if (claimedAssessmentId && claimedAssessmentId !== assessmentId) {
          socket.emit('quiz-error', 'Ujian tidak ditemukan.')
          return
        }

        if (assessmentId) {
          if (!verifiedUserId) {
            socket.emit('quiz-error', 'Silakan login terlebih dahulu.')
            return
          }
          if (existingRoom?.questions && existingRoom.questions.length > 0) {
            socket.emit('quiz-error', 'Sesi sudah dimulai, tidak bisa bergabung lagi.')
            return
          }
          const eligibility = await checkStudentEligibleForLiveAssessment(
            assessmentId,
            verifiedUserId
          )
          if (!eligibility.ok) {
            socket.emit('quiz-error', eligibility.error)
            return
          }
        }

        currentRoomId = quizId
        socket.join(quizId)

        const existing = await getOrCreateRoom(quizId)

        // Ambil timePerQuestion & Quiz.id asli dari match/competition jika ini kuis turnamen
        // (room key = Match.id di jalur ini, bukan Quiz.id — lihat Room.quizId di roomStore.ts).
        // Query DB dilakukan di luar updateRoom: updater harus murni karena bisa diulang saat konflik.
        let matchFields: Pick<
          Room,
          'matchId' | 'competitionId' | 'timePerQuestion' | 'quizId'
        > | null = null
        if (matchId && !existing.matchId) {
          const match = await prisma.match.findUnique({
            where: { id: matchId },
            include: { competition: true },
          })
          if (match) {
            matchFields = {
              matchId,
              competitionId: match.competition.id,
              timePerQuestion: match.competition.timePerQuestion,
              quizId: match.competition.quizId ?? undefined,
            }
            await prisma.match.update({ where: { id: matchId }, data: { quizRoomId: quizId } })
          }
        }

        // Semua penulisan dilakukan pada data terbaru di dalam updateRoom, supaya
        // join bersamaan tidak saling menimpa. Pemain pertama yang join jadi host —
        // divalidasi server-side di start-quiz/next-question. Room ujian live TIDAK
        // pernah dapat host lewat jalur ini — host cuma admin lewat join-spectator.
        let replacedId: string | undefined
        const room = await updateOrCreateRoom(quizId, (r) => {
          replacedId = undefined // updater bisa diulang saat konflik
          if (assessmentId) r.assessmentId = assessmentId
          if (matchFields && !r.matchId) Object.assign(r, matchFields)

          // Kuis biasa/turnamen: satu akun satu pemain. Koneksi terbaru mengambil
          // alih tempat (urutan, skor, status host) milik koneksi lama. Pemain
          // anonim tidak punya akun, jadi tidak dibatasi.
          const index =
            !r.assessmentId && verifiedUserId
              ? r.players.findIndex((p) => p.userId === verifiedUserId)
              : -1
          const player = { id: socket.id, name, userId: verifiedUserId }
          if (index === -1) {
            if (!r.assessmentId && r.players.length === 0) r.hostSocketId = socket.id
            r.players.push(player)
            r.scores[socket.id] = 0
            return
          }

          const previousId = r.players[index].id
          r.players[index] = player
          const score = r.scores[previousId] ?? 0
          delete r.scores[previousId]
          r.scores[socket.id] = score
          if (r.hostSocketId === previousId) r.hostSocketId = socket.id
          if (previousId !== socket.id) replacedId = previousId
        })
        if (!room) return

        // Koneksi lama dikeluarkan dari room sebelum broadcast berikutnya.
        if (replacedId) {
          io.to(replacedId).emit('player-replaced')
          io.in(replacedId).socketsLeave(quizId)
        }

        io.to(quizId).emit('update-player-list', room.players)
        if (replacedId && verifiedUserId) {
          io.to(quizId).emit('update-scores', room.scores)
          sendRunningQuestion(socket, room, verifiedUserId)
        }

        // Dipakai client yang join ulang setelah reconnect: sesi bisa saja sudah
        // selesai, atau hilang karena room kosong dihapus selama koneksi putus.
        if (typeof ack === 'function') {
          ack({ quizRunning: Boolean(room.questions?.length) && !room.quizEnded })
        }
      }
    )

    // ── join-spectator ────────────────────────────────────────────────────────
    socket.on(
      'join-spectator',
      async ({
        quizId,
        name,
        assessmentId,
      }: {
        quizId: string
        name?: string
        assessmentId?: string
      }) => {
        if (!isValidRoomId(quizId)) {
          socket.emit('quiz-error', 'ID room tidak valid.')
          return
        }

        // Sesi ujian live: cuma ADMIN yang boleh masuk room spectator (room ini
        // menerima kunci jawaban) — tidak ada role guru terpisah di app ini.
        if (
          socket.data.role !== 'ADMIN' &&
          (assessmentId || (await resolveAssessmentSession(quizId)).assessmentId)
        ) {
          socket.emit('quiz-error', 'Hanya admin yang bisa memantau sesi ujian live.')
          return
        }

        // assessmentId di payload = admin mau jadi host sesi ujian
        if (assessmentId) {
          const assessment = await prisma.assessment.findUnique({ where: { id: assessmentId } })
          const now = new Date()
          if (!assessment || assessment.status !== 'PUBLISHED') {
            socket.emit('quiz-error', 'Ujian tidak ditemukan atau belum dipublikasikan.')
            return
          }
          if (now < assessment.windowStart || now > assessment.windowEnd) {
            socket.emit('quiz-error', 'Di luar jendela waktu ujian.')
            return
          }
        }

        socket.data.isSpectator = true
        currentRoomId = quizId
        socket.join(quizId)
        socket.join(`spectator:${quizId}`)

        const spectatorUserId = (socket.data.userId as string | undefined) ?? undefined
        const room = await updateOrCreateRoom(quizId, (r) => {
          if (assessmentId) {
            r.assessmentId = assessmentId
            if (!r.hostSocketId) r.hostSocketId = socket.id
          }
          if (!r.spectators) r.spectators = []
          r.spectators.push({ id: socket.id, userId: spectatorUserId, name })
        })
        if (!room) return

        io.to(quizId).emit('update-spectator-count', (room.spectators ?? []).length)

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
      }
    )

    // ── start-quiz ────────────────────────────────────────────────────────────
    // Diemit client sebagai string polos (bukan object) — signature ini HARUS
    // menerima string langsung, bukan destructure object, atau argumennya
    // selalu jadi undefined (lihat catatan bug di ROADMAP.md / plan M2 Slice A).
    socket.on('start-quiz', async (quizId: string) => {
      const room = await getRoom(quizId)
      if (!room || room.quizEnded) return
      if (room.hostSocketId !== socket.id) return
      // Kuis yang sudah berjalan tidak diulang: mengulang dari soal pertama berarti
      // soal yang kuncinya sudah diungkap bisa dijawab lagi.
      if (room.questions?.length) return

      // Muat soal dari DB ke room. Room ujian live (room.assessmentId
      // di-set) pakai jalur soal Assessment + bikin AssessmentAttempt per siswa;
      // room kuis biasa (standalone/turnamen) pakai Quiz seperti sebelumnya.
      const loaded = room.assessmentId
        ? await loadQuestionsForAssessmentRoom(room.assessmentId, room.players)
        : await loadQuestionsForQuizRoom(room.quizId ?? quizId)

      if ('error' in loaded) {
        socket.emit('quiz-error', loaded.error)
        return
      }
      const { questions, attemptByPlayerId } = loaded

      const firstQuestion = questions[0]
      const sessionId = randomUUID()
      const started = await updateRoom(quizId, (r) => {
        r.sessionId ??= sessionId
        r.questions = questions
        r.currentQuestionIndex = 0
        r.questionDeadline = Date.now() + firstQuestion.timeLimit * 1000
        if (attemptByPlayerId.size > 0) {
          r.players = r.players.map((p) => {
            const attemptId = attemptByPlayerId.get(p.id)
            return attemptId ? { ...p, assessmentAttemptId: attemptId } : p
          })
        }
      })

      // Kunci soal-soal ini untuk mode solo sebelum soal pertama terlihat. Gagal
      // mengunci tidak boleh membuat kuis macet.
      if (started?.sessionId) {
        await registerLiveSession(quizId, started.sessionId).catch((err: unknown) =>
          console.error('[live] gagal mengunci soal:', err)
        )
      }

      io.to(quizId).emit('quiz-started', {
        timePerQuestion: room.timePerQuestion ?? 30,
        totalQuestions: questions.length,
      })
      broadcastFirstQuestion(io, quizId, firstQuestion, questions.length)

      for (const [playerId, attemptId] of attemptByPlayerId) {
        io.to(playerId).emit('assessment-attempt-assigned', { attemptId })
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

        // Sesi ujian: hanya peserta yang punya attempt yang dilayani.
        const player = room.players.find((p) => p.id === socket.id)
        if (room.assessmentId && !player?.assessmentAttemptId) return

        // Kuis biasa/turnamen: hanya pemain di room yang dilayani, karena balasannya
        // memuat kunci jawaban. Penolakan dikabarkan supaya client yang reconnect
        // (socket.id baru, belum join ulang) tidak menunggu answer-result selamanya.
        if (!player) {
          socket.emit('answer-rejected', { questionIndex })
          return
        }

        // Tolak jawaban yang nyasar ke soal yang sudah lewat (mis. terkirim
        // tepat saat server sudah advance ke soal berikutnya).
        if (questionIndex !== room.currentQuestionIndex) return

        // Tolak jawaban yang masuk setelah batas waktu soal ini berakhir —
        // sebelumnya timer murni kosmetik di client, sekarang server yang
        // jadi sumber kebenaran.
        if (room.questionDeadline && Date.now() > room.questionDeadline) return

        // Cegah jawaban ganda — atomic Redis NX agar race condition tidak lolos.
        // Kuncinya per akun (bukan per koneksi) supaya ganti koneksi tidak memberi
        // kesempatan menjawab ulang setelah melihat kunci jawaban.
        const account = player.userId ?? socket.id
        const answerKey = `ans:${quizId}:${room.sessionId}:q${room.currentQuestionIndex}:${account}`
        const claimed = await redis.set(answerKey, '1', { nx: true, ex: 300 })
        if (!claimed) return

        const question = room.questions[room.currentQuestionIndex]
        const isCorrect = question.correctAnswer === String(answerIndex)

        if (!player.assessmentAttemptId) {
          // Kuis biasa/turnamen: cuma disimpan dulu. Benar/salah, kunci, skor, dan XP
          // menyusul saat soal ditutup (lihat advanceQuestion).
          let accepted = false
          await updateRoom(quizId, (r) => {
            // Soal bisa sudah ditutup sejak room dibaca di atas.
            accepted = !r.quizEnded && r.currentQuestionIndex === questionIndex
            if (!accepted) return
            r.pendingAnswers = {
              ...r.pendingAnswers,
              [account]: {
                userId: player.userId,
                isCorrect,
                timeSpent: validateTimeSpent(timeSpent),
              },
            }
          })
          if (accepted) socket.emit('answer-received', { questionIndex })
          return
        }

        // Ujian live: skor & benar/salah disembunyikan dari siswa selama sesi
        // berjalan — cuma konfirmasi "tersimpan". Host tetap lihat skor lewat room
        // spectator (khusus admin).
        const updated = await updateRoom(quizId, (r) => {
          if (isCorrect) {
            r.scores[socket.id] = (r.scores[socket.id] ?? 0) + question.points
          }
        })
        socket.emit('answer-result', { received: true, questionIndex })
        if (updated) {
          io.to(`spectator:${quizId}`).emit('update-scores', updated.scores)
        }

        // Simpan jawaban sebagai teks opsi ke AssessmentAnswer — dinilai ulang
        // otentik di akhir sesi lewat gradeAndFinalizeAttempt (lib/assessment.ts),
        // sama seperti PATCH .../answers/[questionId] M1. Tidak ada XP per-jawaban
        // di sini — XP diberikan sekali di akhir sesi.
        const answerText = question.options[answerIndex] ?? null
        prisma.assessmentAnswer
          .update({
            where: {
              attemptId_questionId: {
                attemptId: player.assessmentAttemptId,
                questionId: question.id,
              },
            },
            data: { answer: answerText, answeredAt: new Date() },
          })
          .catch((err: unknown) => console.error('[assessment-live] gagal simpan jawaban:', err))
      }
    )

    // ── next-question ─────────────────────────────────────────────────────────
    socket.on('next-question', async (quizId: string) => {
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
      const roomId = currentRoomId

      if (socket.data.isSpectator) {
        const room = await updateRoom(roomId, (r) => {
          r.spectators = (r.spectators ?? []).filter((s) => s.id !== socket.id)
          // Host ujian live cuma diklaim lewat join-spectator (admin), bukan
          // room.players — kalau host itu yang disconnect, lepas klaimnya supaya
          // admin lain (atau admin yang sama, reconnect) bisa jadi host lagi.
          if (r.assessmentId && r.hostSocketId === socket.id) {
            r.hostSocketId = undefined
          }
        })
        if (room) io.to(roomId).emit('update-spectator-count', (room.spectators ?? []).length)
        return
      }

      const room = await updateRoom(roomId, (r) => {
        delete r.scores[socket.id]
        r.players = r.players.filter((p) => p.id !== socket.id)
        // Kalau host yang disconnect, pemain berikutnya jadi host — konsisten
        // dengan client yang menurunkan status host dari urutan pertama di
        // update-player-list (lihat app/quiz/[quizId]/page.tsx).
        if (r.players.length > 0 && r.hostSocketId === socket.id) {
          r.hostSocketId = r.players[0].id
        }
      })
      if (!room) return

      if (room.players.length === 0) {
        // Hapus hanya kalau room masih kosong saat penghapusan dilakukan — pemain
        // yang join bersamaan tidak ikut terhapus. Timer auto-advance dibersihkan
        // hanya kalau room benar-benar dihapus.
        if (await deleteRoomIfEmpty(roomId)) {
          clearAutoAdvance(roomId)
          await persistAbandonedAnswers(io, room)
        }
        return
      }

      io.to(roomId).emit('update-player-list', room.players)
      io.to(roomId).emit('update-scores', room.scores)
    })
  })
}
