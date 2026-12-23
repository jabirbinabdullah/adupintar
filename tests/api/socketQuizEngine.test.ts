import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createServer, type Server as HttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { randomUUID } from 'node:crypto'
import { Server as SocketIOServer } from 'socket.io'
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client'
import type { RoomQuestion } from '@/lib/roomStore'
import type * as QuizEngineModule from '@/lib/quizEngine'

// ─── Mock ─────────────────────────────────────────────────────────────────────
// Fake Redis in-memory — cukup untuk lib/roomStore.ts jalan dengan logic asli
// tanpa Upstash sungguhan (pola sama seperti tests/api/rateLimit.test.ts).
const { fakeRedisStore } = vi.hoisted(() => ({ fakeRedisStore: new Map<string, string>() }))

vi.mock('@/lib/redis', async () => {
  const { createFakeRedis } = await import('../helpers/fakeRedis')
  return { default: createFakeRedis(fakeRedisStore) }
})

// Baca userId terverifikasi dari query param `token` di handshake — tiap
// client test bisa "login" sebagai user berbeda tanpa JWT sungguhan.
vi.mock('next-auth/jwt', () => ({
  getToken: vi.fn(async ({ req }: { req: { url?: string } }) => {
    const url = new URL(req.url ?? '', 'http://localhost')
    const token = url.searchParams.get('token')
    return token ? { sub: token } : null
  }),
}))

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    match: { findUnique: vi.fn(), update: vi.fn() },
    quiz: { findUnique: vi.fn() },
    assessment: { findUnique: vi.fn().mockResolvedValue(null) },
    questionAnswer: { create: vi.fn() },
    question: { update: vi.fn() },
    $transaction: vi.fn().mockResolvedValue([{}, {}]),
  },
}))
vi.mock('@/lib/prisma', () => ({ default: mockPrisma }))

vi.mock('@/lib/xp', () => ({ awardXp: vi.fn().mockResolvedValue(0) }))

const { mockFinishQuizAttemptForUser } = vi.hoisted(() => ({
  mockFinishQuizAttemptForUser: vi.fn().mockResolvedValue({ totalXp: 0, currentStreak: 0 }),
}))
vi.mock('@/lib/quizCompletion', () => ({
  finishQuizAttemptForUser: mockFinishQuizAttemptForUser,
}))

vi.mock('@/lib/quizEngine', async (importOriginal) => {
  const actual = await importOriginal<typeof QuizEngineModule>()
  return { ...actual, loadQuestionsFromDB: vi.fn() }
})

import { loadQuestionsFromDB } from '@/lib/quizEngine'
import { awardXp } from '@/lib/xp'
import { registerQuizSocketHandlers } from '@/lib/socketQuizHandlers'
import redis from '@/lib/redis'
import { isHeldByLiveSession } from '@/lib/liveQuestions'

// ─── Fixtures & helpers ────────────────────────────────────────────────────────

const question = (overrides: Partial<RoomQuestion> = {}): RoomQuestion => ({
  id: 'q1',
  content: 'Soal contoh',
  type: 'MULTIPLE_CHOICE',
  options: ['Benar', 'Salah'],
  correctAnswer: '0',
  points: 10,
  imageUrl: null,
  explanation: null,
  difficulty: 'EASY',
  timeLimit: 30,
  ...overrides,
})

async function startServer(): Promise<{ httpServer: HttpServer; port: number }> {
  const httpServer = createServer()
  const io = new SocketIOServer(httpServer)
  registerQuizSocketHandlers(io)
  await new Promise<void>((resolve) => httpServer.listen(0, resolve))
  const port = (httpServer.address() as AddressInfo).port
  return { httpServer, port }
}

function connectClient(port: number, token: string): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const socket = ioClient(`http://localhost:${port}`, {
      query: { token },
      transports: ['websocket'],
    })
    socket.on('connect', () => resolve(socket))
    socket.on('connect_error', reject)
  })
}

function waitForEvent<T = unknown>(
  socket: ClientSocket,
  event: string,
  timeout = 3000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout menunggu event "${event}"`)), timeout)
    socket.once(event, (payload: T) => {
      clearTimeout(timer)
      resolve(payload)
    })
  })
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

let httpServer: HttpServer
let port: number
let clients: ClientSocket[] = []

beforeEach(async () => {
  vi.clearAllMocks()
  fakeRedisStore.clear()
  mockFinishQuizAttemptForUser.mockClear()
  clients = []
  ;({ httpServer, port } = await startServer())
})

afterEach(async () => {
  clients.forEach((c) => c.disconnect())
  await new Promise<void>((resolve) => httpServer.close(() => resolve()))
})

// Room id unik per pemanggilan: room konstan bisa bocor antar test, karena
// handler disconnect test sebelumnya masih bisa menulis ke store yang sama.
const roomId = (base: string) => `${base}-${randomUUID().slice(0, 8)}`

async function join(quizId: string, name: string, userId: string, matchId?: string) {
  const socket = await connectClient(port, userId)
  clients.push(socket)
  // Tunggu update yang memuat socket ini sendiri. Handler menulis ke store sebelum
  // emit, tapi update milik pemain lain bisa tiba lebih dulu dan belum memuat kita.
  const joined = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout menunggu update-player-list')), 3000)
    socket.on('update-player-list', (players: { id: string }[]) => {
      if (!players.some((p) => p.id === socket.id)) return
      clearTimeout(timer)
      resolve()
    })
  })
  socket.emit('join-room', { quizId, name, userId, matchId })
  await joined
  return socket
}

// ─── Tests ──────────────────────────────────────────────────────────────────────

describe('registerQuizSocketHandlers — start-quiz', () => {
  it('start-quiz dikirim sebagai string polos (persis cara client asli emit) berhasil memuat soal pertama', async () => {
    const quizId = roomId('quiz1')
    mockPrisma.quiz.findUnique.mockResolvedValue({
      id: quizId,
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    vi.mocked(loadQuestionsFromDB).mockResolvedValue([
      question({ id: 'q1' }),
      question({ id: 'q2' }),
    ])

    const host = await join(quizId, 'Alice', 'alice')
    const guest = await join(quizId, 'Bob', 'bob')

    const hostQuestion = waitForEvent(host, 'new-question')
    const guestQuestion = waitForEvent(guest, 'new-question')
    // Persis seperti app/quiz/[quizId]/page.tsx: emit string polos, bukan object.
    host.emit('start-quiz', quizId)

    await expect(hostQuestion).resolves.toMatchObject({ index: 0 })
    await expect(guestQuestion).resolves.toMatchObject({ index: 0 })
  })

  it('non-host emit start-quiz/next-question tidak berefek', async () => {
    const quizId = roomId('quiz2')
    mockPrisma.quiz.findUnique.mockResolvedValue({
      id: quizId,
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    vi.mocked(loadQuestionsFromDB).mockResolvedValue([question()])

    const host = await join(quizId, 'Alice', 'alice')
    const guest = await join(quizId, 'Bob', 'bob')
    void host

    guest.emit('start-quiz', quizId)
    await expect(waitForEvent(guest, 'quiz-started', 500)).rejects.toThrow()
  })

  it('host disconnect di tengah lobby — pemain lain otomatis jadi host', async () => {
    const quizId = roomId('quiz3')
    mockPrisma.quiz.findUnique.mockResolvedValue({
      id: quizId,
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    vi.mocked(loadQuestionsFromDB).mockResolvedValue([question()])

    const host = await join(quizId, 'Alice', 'alice')
    const guest = await join(quizId, 'Bob', 'bob')

    const guestSeesUpdate = waitForEvent(guest, 'update-player-list')
    host.disconnect()
    await guestSeesUpdate

    const started = waitForEvent(guest, 'quiz-started')
    guest.emit('start-quiz', quizId)
    await expect(started).resolves.toBeDefined()
  })
})

describe('registerQuizSocketHandlers — resolusi quizId turnamen', () => {
  it('menyimpan QuizResult dengan Quiz.id asli, bukan Match.id, untuk room turnamen', async () => {
    const matchId = roomId('match1')
    mockPrisma.match.findUnique.mockImplementation(
      async (args: { include?: { competition?: boolean; participant1?: unknown } }) => {
        if (args.include?.competition) {
          return {
            id: matchId,
            status: 'IN_PROGRESS',
            competition: { id: 'comp1', quizId: 'realQuiz1', timePerQuestion: 30 },
          }
        }
        return null // resolveQuizMatch — tidak relevan untuk assertion ini
      }
    )
    mockPrisma.quiz.findUnique.mockResolvedValue({
      id: 'realQuiz1',
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    vi.mocked(loadQuestionsFromDB).mockResolvedValue([question({ id: 'q1' })])

    // Room key = Match.id (persis app/competitions/[id]/MatchLiveView.tsx: /quiz/${match.id})
    const host = await join(matchId, 'Alice', 'alice', matchId)

    const newQuestion = waitForEvent(host, 'new-question')
    host.emit('start-quiz', matchId)
    await newQuestion

    const answered = waitForEvent(host, 'answer-received')
    host.emit('submit-answer', { quizId: matchId, answerIndex: 0, questionIndex: 0 })
    await answered

    const finished = waitForEvent(host, 'quiz-finished')
    host.emit('next-question', matchId) // satu-satunya soal — kuis selesai
    await finished

    expect(mockFinishQuizAttemptForUser).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'alice', quizId: 'realQuiz1' })
    )
  })
})

describe('registerQuizSocketHandlers — timer server-side', () => {
  it('menolak jawaban setelah deadline & auto-advance ke soal berikutnya tanpa aksi host', async () => {
    const quizId = roomId('quizTimer')
    mockPrisma.quiz.findUnique.mockResolvedValue({
      id: quizId,
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    vi.mocked(loadQuestionsFromDB).mockResolvedValue([
      question({ id: 'q1', timeLimit: 1 }),
      question({ id: 'q2', timeLimit: 1 }),
    ])

    const host = await join(quizId, 'Alice', 'alice')

    const firstQuestion = waitForEvent(host, 'new-question')
    host.emit('start-quiz', quizId)
    await expect(firstQuestion).resolves.toMatchObject({ index: 0 })

    // Lewat deadline (1 detik) tapi sebelum grace auto-advance (+2 detik) habis.
    await sleep(1300)

    let answerReceived = false
    host.once('answer-received', () => {
      answerReceived = true
    })
    host.emit('submit-answer', { quizId, answerIndex: 0, questionIndex: 0 })
    await sleep(300)
    expect(answerReceived).toBe(false)

    const secondQuestion = waitForEvent(host, 'new-question', 5000)
    await expect(secondQuestion).resolves.toMatchObject({ index: 1 })
  }, 10000)

  it('membersihkan room dengan player "hantu" (tidak ada socket yang benar-benar terhubung), bukan terus auto-advance selamanya', async () => {
    // Reproduksi temuan verifikasi manual di server dev sungguhan: race
    // disconnect (dua socket disconnect nyaris bersamaan) bisa menyisakan
    // player "hantu" — entri di room.players yang socket-nya sudah putus,
    // tapi lolos dari cleanup normal handler disconnect karena lost-update
    // race di updateRoom (baca-ubah-tulis tidak atomik). Auto-advance tidak
    // boleh terus mendorong soal berikutnya selamanya untuk room begini.
    const quizId = roomId('quizAbandoned')
    mockPrisma.quiz.findUnique.mockResolvedValue({
      id: quizId,
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    vi.mocked(loadQuestionsFromDB).mockResolvedValue([
      question({ id: 'q1', timeLimit: 1 }),
      question({ id: 'q2', timeLimit: 1 }),
    ])

    const host = await join(quizId, 'Alice', 'alice')
    const firstQuestion = waitForEvent(host, 'new-question')
    host.emit('start-quiz', quizId)
    await firstQuestion

    // Simulasikan langsung state "hantu" tanpa lewat disconnect handler asli
    // (persis bentuk korupsi yang ditemukan, bukan cuma "0 pemain").
    const raw = fakeRedisStore.get(`room:${quizId}`)
    expect(raw).toBeDefined()
    const room = JSON.parse(raw!)
    room.players = [{ id: 'ghost-socket-id-tidak-terhubung', name: 'Ghost' }]
    fakeRedisStore.set(`room:${quizId}`, JSON.stringify(room))

    // Lewat 1x siklus timeLimit+grace tanpa satu pun socket pemain yang
    // benar-benar terhubung ke server.
    await sleep(3500)

    expect(fakeRedisStore.has(`room:${quizId}`)).toBe(false)
  }, 10000)
})

describe('registerQuizSocketHandlers — join bersamaan', () => {
  it('dua pemain yang join bersamaan keduanya tercatat, dan hanya satu yang jadi host', async () => {
    const quizId = roomId('quizConcurrent')
    const [alice, bob] = await Promise.all([
      join(quizId, 'Alice', 'alice'),
      join(quizId, 'Bob', 'bob'),
    ])

    // Tunggu state final di store untuk memastikan kedua join tercatat
    await vi.waitFor(
      () => {
        const room = JSON.parse(fakeRedisStore.get(`room:${quizId}`) ?? 'null')
        expect(room.players.map((p: { id: string }) => p.id).sort()).toEqual(
          [alice.id, bob.id].sort()
        )
        expect([alice.id, bob.id]).toContain(room.hostSocketId)
      },
      { timeout: 3000 }
    )
  }, 10000)
})

describe('registerQuizSocketHandlers — submit-answer dari non-peserta', () => {
  const setupQuiz = (quizId: string) => {
    mockPrisma.quiz.findUnique.mockResolvedValue({
      id: quizId,
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    vi.mocked(loadQuestionsFromDB).mockResolvedValue([
      question({ id: 'q1', explanation: 'Pembahasan rahasia' }),
    ])
  }

  async function startQuiz(quizId: string) {
    const host = await join(quizId, 'Alice', 'alice')
    const firstQuestion = waitForEvent(host, 'new-question')
    host.emit('start-quiz', quizId)
    await firstQuestion
    return host
  }

  it('socket yang tidak pernah join-room ditolak, tanpa menerima kunci jawaban', async () => {
    const quizId = roomId('quizOutsider')
    setupQuiz(quizId)
    await startQuiz(quizId)

    const outsider = await connectClient(port, 'mallory')
    clients.push(outsider)
    let answerResult: unknown
    outsider.on('answer-result', (payload: unknown) => {
      answerResult = payload
    })

    const rejected = waitForEvent(outsider, 'answer-rejected')
    outsider.emit('submit-answer', { quizId, answerIndex: 0, questionIndex: 0 })

    await expect(rejected).resolves.toEqual({ questionIndex: 0 })
    expect(answerResult).toBeUndefined()
    const room = JSON.parse(fakeRedisStore.get(`room:${quizId}`)!)
    expect(room.scores[outsider.id!]).toBeUndefined()
    expect(room.pendingAnswers ?? {}).toEqual({})
    expect([...fakeRedisStore.keys()].filter((k) => k.startsWith(`ans:${quizId}:`))).toEqual([])
  })

  it('pemain yang reconnect ditolak dulu, lalu bisa menjawab setelah join-room ulang', async () => {
    const quizId = roomId('quizRejoin')
    setupQuiz(quizId)
    const host = await startQuiz(quizId)
    const bob = await join(quizId, 'Bob', 'bob')

    const hostSeesLeave = waitForEvent(host, 'update-player-list')
    bob.disconnect()
    await hostSeesLeave
    const bobAgain = await connectClient(port, 'bob')
    clients.push(bobAgain)

    const rejected = waitForEvent(bobAgain, 'answer-rejected')
    bobAgain.emit('submit-answer', { quizId, answerIndex: 0, questionIndex: 0 })
    await rejected

    const ack = await bobAgain.timeout(3000).emitWithAck('join-room', { quizId, name: 'Bob' })
    expect(ack).toEqual({ quizRunning: true })

    const received = waitForEvent(bobAgain, 'answer-received')
    bobAgain.emit('submit-answer', { quizId, answerIndex: 0, questionIndex: 0 })
    await received
    const result = waitForEvent(bobAgain, 'answer-result')
    host.emit('next-question', quizId)
    await expect(result).resolves.toMatchObject({ correct: true, yourScore: 10 })
  })

  it('ack join-room melaporkan quizRunning false kalau sesi sebelumnya sudah hilang', async () => {
    const quizId = roomId('quizGone')
    setupQuiz(quizId)
    const host = await startQuiz(quizId)

    // Pemain tunggal putus: room dihapus bersama sesi kuisnya.
    host.disconnect()
    await vi.waitFor(() => expect(fakeRedisStore.has(`room:${quizId}`)).toBe(false))

    const again = await connectClient(port, 'alice')
    clients.push(again)
    await expect(
      again.timeout(3000).emitWithAck('join-room', { quizId, name: 'Alice' })
    ).resolves.toEqual({ quizRunning: false })
  })
})

describe('registerQuizSocketHandlers — satu akun satu pemain per room', () => {
  const setupQuiz = (quizId: string) => {
    mockPrisma.quiz.findUnique.mockResolvedValue({
      id: quizId,
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    vi.mocked(loadQuestionsFromDB).mockResolvedValue([
      question({ id: 'q1' }),
      question({ id: 'q2' }),
    ])
  }

  const readRoom = (quizId: string) => JSON.parse(fakeRedisStore.get(`room:${quizId}`)!)

  async function startQuiz(quizId: string, host: ClientSocket) {
    const firstQuestion = waitForEvent(host, 'new-question')
    host.emit('start-quiz', quizId)
    await firstQuestion
  }

  async function answer(socket: ClientSocket, quizId: string, answerIndex = 0) {
    const answered = waitForEvent(socket, 'answer-received')
    socket.emit('submit-answer', { quizId, answerIndex, questionIndex: 0 })
    await answered
  }

  async function expectNotAccepted(socket: ClientSocket, quizId: string) {
    const noResult = expect(waitForEvent(socket, 'answer-received', 400)).rejects.toThrow()
    socket.emit('submit-answer', { quizId, answerIndex: 0, questionIndex: 0 })
    await noResult
  }

  async function connectAs(userId: string) {
    const socket = await connectClient(port, userId)
    clients.push(socket)
    return socket
  }

  const rejoin = (socket: ClientSocket, quizId: string, name: string) =>
    socket.timeout(3000).emitWithAck('join-room', { quizId, name })

  it('koneksi kedua menggantikan yang lama, membawa skor dan status host', async () => {
    const quizId = roomId('quizReplace')
    setupQuiz(quizId)
    const lama = await join(quizId, 'Alice', 'alice')
    const bob = await join(quizId, 'Bob', 'bob')
    await startQuiz(quizId, lama)
    await answer(lama, quizId)
    const nextQuestion = waitForEvent(lama, 'new-question')
    lama.emit('next-question', quizId)
    await nextQuestion

    const replaced = waitForEvent(lama, 'player-replaced')
    const baru = await connectAs('alice')
    await rejoin(baru, quizId, 'Alice')
    await replaced

    const room = readRoom(quizId)
    expect(room.players.map((p: { id: string }) => p.id)).toEqual([baru.id, bob.id])
    expect(room.scores).toEqual({ [baru.id!]: 10, [bob.id!]: 0 })
    expect(room.hostSocketId).toBe(baru.id)

    const lamaDapatHasil = expect(waitForEvent(lama, 'quiz-finished', 400)).rejects.toThrow()
    const baruDapatHasil = waitForEvent(baru, 'quiz-finished')
    baru.emit('next-question', quizId)
    await expect(baruDapatHasil).resolves.toEqual({ [baru.id!]: 10, [bob.id!]: 0 })
    await lamaDapatHasil
  })

  it('koneksi pengganti di tengah kuis menerima soal berjalan, tanpa kunci jawaban', async () => {
    const quizId = roomId('quizSnapshot')
    setupQuiz(quizId)
    const lama = await join(quizId, 'Alice', 'alice')
    await startQuiz(quizId, lama)

    const baru = await connectAs('alice')
    const started = waitForEvent(baru, 'quiz-started')
    const current = waitForEvent<Record<string, unknown>>(baru, 'new-question')
    await rejoin(baru, quizId, 'Alice')

    await expect(started).resolves.toMatchObject({ totalQuestions: 2 })
    const snapshot = await current
    expect(snapshot).toMatchObject({ index: 0, alreadyAnswered: false })
    expect(snapshot.timeLeft).toBeGreaterThan(0)
    expect(snapshot.timeLeft).toBeLessThanOrEqual(30)
    expect(snapshot).not.toHaveProperty('correctAnswer')
    expect(snapshot).not.toHaveProperty('explanation')
  })

  it('akun yang sudah menjawab tidak bisa menjawab lagi lewat koneksi pengganti', async () => {
    const quizId = roomId('quizNoReanswer')
    setupQuiz(quizId)
    const lama = await join(quizId, 'Alice', 'alice')
    await startQuiz(quizId, lama)
    await answer(lama, quizId)

    const baru = await connectAs('alice')
    const current = waitForEvent(baru, 'new-question')
    await rejoin(baru, quizId, 'Alice')
    await expect(current).resolves.toMatchObject({ alreadyAnswered: true })

    await expectNotAccepted(baru, quizId)

    const result = waitForEvent(baru, 'answer-result')
    baru.emit('next-question', quizId)
    await expect(result).resolves.toMatchObject({ correct: true, yourScore: 10 })
    expect(readRoom(quizId).scores).toEqual({ [baru.id!]: 10 })
    expect(awardXp).toHaveBeenCalledTimes(1)
  })

  it('mengintip kunci dari koneksi kedua menghabiskan jatah jawab akun itu', async () => {
    const quizId = roomId('quizPeek')
    setupQuiz(quizId)
    const utama = await join(quizId, 'Alice', 'alice')
    await startQuiz(quizId, utama)

    const pengintip = await connectAs('alice')
    await rejoin(pengintip, quizId, 'Alice')
    await answer(pengintip, quizId, 1)
    await rejoin(utama, quizId, 'Alice')

    await expectNotAccepted(utama, quizId)
    expect(readRoom(quizId).scores).toEqual({ [utama.id!]: 0 })
  })

  it('join-room dua kali dari socket yang sama tidak menggandakan pemain', async () => {
    const quizId = roomId('quizTwice')
    const alice = await join(quizId, 'Alice', 'alice')
    const notReplaced = expect(waitForEvent(alice, 'player-replaced', 400)).rejects.toThrow()

    await rejoin(alice, quizId, 'Alice')

    await notReplaced
    expect(readRoom(quizId).players).toHaveLength(1)
  })

  it('pemain anonim tidak saling menggantikan', async () => {
    const quizId = roomId('quizAnon')
    await join(quizId, 'Tamu 1', '')
    await join(quizId, 'Tamu 2', '')

    expect(readRoom(quizId).players).toHaveLength(2)
  })

  it('sesi baru di room yang sama tidak mewarisi jatah jawab sesi lama', async () => {
    const quizId = roomId('quizNewSession')
    setupQuiz(quizId)
    const pertama = await join(quizId, 'Alice', 'alice')
    await startQuiz(quizId, pertama)
    await answer(pertama, quizId)
    pertama.disconnect()
    await vi.waitFor(() => expect(fakeRedisStore.has(`room:${quizId}`)).toBe(false))

    const kedua = await join(quizId, 'Alice', 'alice')
    await startQuiz(quizId, kedua)

    await answer(kedua, quizId)
  })
})

describe('registerQuizSocketHandlers — hasil jawaban ditahan sampai soal berakhir', () => {
  const setupQuiz = (quizId: string, count = 2, timeLimit = 30) => {
    mockPrisma.quiz.findUnique.mockResolvedValue({
      id: quizId,
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    vi.mocked(loadQuestionsFromDB).mockResolvedValue(
      Array.from({ length: count }, (_, i) =>
        question({ id: `q${i + 1}`, explanation: 'Pembahasan rahasia', timeLimit })
      )
    )
  }

  const readRoom = (quizId: string) => JSON.parse(fakeRedisStore.get(`room:${quizId}`)!)

  async function startQuiz(quizId: string, host: ClientSocket) {
    const firstQuestion = waitForEvent(host, 'new-question')
    host.emit('start-quiz', quizId)
    await firstQuestion
  }

  async function answer(socket: ClientSocket, quizId: string, answerIndex = 0) {
    const received = waitForEvent(socket, 'answer-received')
    socket.emit('submit-answer', { quizId, answerIndex, questionIndex: 0 })
    await received
  }

  async function spectate(quizId: string) {
    const socket = await connectClient(port, 'penonton')
    clients.push(socket)
    const joined = waitForEvent(socket, 'update-player-list')
    socket.emit('join-spectator', { quizId })
    await joined
    return socket
  }

  // Catat urutan event yang diterima satu socket
  function record(socket: ClientSocket) {
    const events: string[] = []
    socket.onAny((event: string) => events.push(event))
    return events
  }

  it('selama soal terbuka tidak ada kunci, benar/salah, skor, atau XP yang keluar', async () => {
    const quizId = roomId('holdOpen')
    setupQuiz(quizId)
    const alice = await join(quizId, 'Alice', 'alice')
    const bob = await join(quizId, 'Bob', 'bob')
    const penonton = await spectate(quizId)
    // Tunggu soal pertama sampai di semua socket sebelum mulai merekam
    const delivered = [bob, penonton].map((socket) => waitForEvent(socket, 'new-question'))
    await startQuiz(quizId, alice)
    await Promise.all(delivered)
    const eventsAlice = record(alice)
    const eventsBob = record(bob)
    const eventsPenonton = record(penonton)

    const received = waitForEvent(bob, 'answer-received')
    bob.emit('submit-answer', { quizId, answerIndex: 0, questionIndex: 0 })
    await expect(received).resolves.toEqual({ questionIndex: 0 })
    await sleep(200)

    expect(eventsBob).toEqual(['answer-received'])
    expect(eventsAlice).toEqual([])
    expect(eventsPenonton).toEqual([])
    expect(readRoom(quizId).scores).toEqual({ [alice.id!]: 0, [bob.id!]: 0 })
    expect(awardXp).not.toHaveBeenCalled()
    expect(mockPrisma.$transaction).not.toHaveBeenCalled()
  })

  it('saat host menutup soal, hasil, skor, dan XP dikirim sebelum soal berikutnya', async () => {
    const quizId = roomId('holdClose')
    setupQuiz(quizId)
    const alice = await join(quizId, 'Alice', 'alice')
    const bob = await join(quizId, 'Bob', 'bob')
    await startQuiz(quizId, alice)
    await answer(bob, quizId)

    const events = record(bob)
    const result = waitForEvent(bob, 'answer-result')
    const scores = waitForEvent(alice, 'update-scores')
    const next = waitForEvent(bob, 'new-question')
    alice.emit('next-question', quizId)

    await expect(result).resolves.toEqual({
      questionIndex: 0,
      correct: true,
      correctAnswer: '0',
      explanation: 'Pembahasan rahasia',
      yourScore: 10,
      xpAwarded: 10,
    })
    await expect(scores).resolves.toEqual({ [alice.id!]: 0, [bob.id!]: 10 })
    await next
    expect(events.indexOf('answer-result')).toBeLessThan(events.indexOf('new-question'))
    expect(awardXp).toHaveBeenCalledWith('bob', 'QUIZ_ANSWER_CORRECT', 10)
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1)
  })

  it('timer juga menutup soal dan mengirim hasilnya', async () => {
    const quizId = roomId('holdTimer')
    setupQuiz(quizId, 2, 1)
    const alice = await join(quizId, 'Alice', 'alice')
    await startQuiz(quizId, alice)
    await answer(alice, quizId, 1)

    await expect(waitForEvent(alice, 'answer-result', 6000)).resolves.toMatchObject({
      correct: false,
      yourScore: 0,
      xpAwarded: 0,
    })
  }, 10000)

  it('soal terakhir: hasil dikirim dulu, lalu skor akhir memuat jawaban itu', async () => {
    const quizId = roomId('holdLast')
    setupQuiz(quizId, 1)
    const alice = await join(quizId, 'Alice', 'alice')
    await startQuiz(quizId, alice)
    await answer(alice, quizId)

    const events = record(alice)
    const finished = waitForEvent(alice, 'quiz-finished')
    alice.emit('next-question', quizId)

    await expect(finished).resolves.toEqual({ [alice.id!]: 10 })
    expect(events.indexOf('answer-result')).toBeGreaterThanOrEqual(0)
    expect(events.indexOf('answer-result')).toBeLessThan(events.indexOf('quiz-finished'))
    await vi.waitFor(() =>
      expect(mockFinishQuizAttemptForUser).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'alice', score: 10 })
      )
    )
  })

  it('soal sudah tertutup saat kunci dikirim ke penonton', async () => {
    const quizId = roomId('holdReveal')
    setupQuiz(quizId)
    const alice = await join(quizId, 'Alice', 'alice')
    const penonton = await spectate(quizId)
    await startQuiz(quizId, alice)

    // Perlambat penulisan penutupan soal supaya urutan "tutup lalu kirim" teruji
    const originalEval = redis.eval.bind(redis)
    const slowEval = vi.spyOn(redis, 'eval').mockImplementationOnce(async (...args) => {
      await sleep(300)
      return originalEval(...args)
    })
    const indexAtReveal = new Promise<number>((resolve) => {
      penonton.once('question-reveal', () => resolve(readRoom(quizId).currentQuestionIndex))
    })
    alice.emit('next-question', quizId)

    await expect(indexAtReveal).resolves.toBe(1)
    slowEval.mockRestore()
  })

  it('mengunci soal untuk mode solo sampai soal itu berakhir', async () => {
    const quizId = roomId('holdSoloLock')
    setupQuiz(quizId)
    vi.mocked(loadQuestionsFromDB).mockResolvedValue([
      question({ id: 'lock-1' }),
      question({ id: 'lock-2' }),
    ])
    const alice = await join(quizId, 'Alice', 'alice')
    await startQuiz(quizId, alice)

    await expect(isHeldByLiveSession(['lock-1'])).resolves.toBe(true)
    await expect(isHeldByLiveSession(['lock-2'])).resolves.toBe(true)

    const next = waitForEvent(alice, 'new-question')
    alice.emit('next-question', quizId)
    await next
    await expect(isHeldByLiveSession(['lock-1'])).resolves.toBe(false)
    await expect(isHeldByLiveSession(['lock-2'])).resolves.toBe(true)

    const finished = waitForEvent(alice, 'quiz-finished')
    alice.emit('next-question', quizId)
    await finished
    await expect(isHeldByLiveSession(['lock-2'])).resolves.toBe(false)
  })

  it('start-quiz di tengah kuis tidak mengulang dari soal pertama', async () => {
    const quizId = roomId('holdRestart')
    setupQuiz(quizId)
    const alice = await join(quizId, 'Alice', 'alice')
    await startQuiz(quizId, alice)
    const next = waitForEvent(alice, 'new-question')
    alice.emit('next-question', quizId)
    await next

    const noRestart = expect(waitForEvent(alice, 'quiz-started', 400)).rejects.toThrow()
    alice.emit('start-quiz', quizId)

    await noRestart
    expect(readRoom(quizId).currentQuestionIndex).toBe(1)
  })

  it('jawaban yang belum dikabarkan ikut pindah ke koneksi pengganti', async () => {
    const quizId = roomId('holdReplace')
    setupQuiz(quizId)
    const lama = await join(quizId, 'Alice', 'alice')
    await startQuiz(quizId, lama)
    await answer(lama, quizId)

    const baru = await connectClient(port, 'alice')
    clients.push(baru)
    await baru.timeout(3000).emitWithAck('join-room', { quizId, name: 'Alice' })
    const result = waitForEvent(baru, 'answer-result')
    baru.emit('next-question', quizId)

    await expect(result).resolves.toMatchObject({ correct: true, yourScore: 10 })
  })

  it('pemain yang keluar sebelum soal ditutup tetap dapat XP, tanpa skor di room', async () => {
    const quizId = roomId('holdLeave')
    setupQuiz(quizId)
    const alice = await join(quizId, 'Alice', 'alice')
    const bob = await join(quizId, 'Bob', 'bob')
    await startQuiz(quizId, alice)
    await answer(bob, quizId)

    const left = waitForEvent(alice, 'update-player-list')
    bob.disconnect()
    await left
    expect(awardXp).not.toHaveBeenCalled()

    const next = waitForEvent(alice, 'new-question')
    alice.emit('next-question', quizId)
    await next

    await vi.waitFor(() => expect(awardXp).toHaveBeenCalledWith('bob', 'QUIZ_ANSWER_CORRECT', 10))
    expect(Object.keys(readRoom(quizId).scores)).toEqual([alice.id])
  })

  it('pemain tunggal yang keluar sebelum soal ditutup tetap dapat XP', async () => {
    const quizId = roomId('holdSolo')
    setupQuiz(quizId)
    const alice = await join(quizId, 'Alice', 'alice')
    await startQuiz(quizId, alice)
    await answer(alice, quizId)

    alice.disconnect()

    await vi.waitFor(() => expect(awardXp).toHaveBeenCalledWith('alice', 'QUIZ_ANSWER_CORRECT', 10))
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1)
  })
})
