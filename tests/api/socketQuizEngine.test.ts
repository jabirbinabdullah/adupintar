import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createServer, type Server as HttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Server as SocketIOServer } from 'socket.io'
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client'
import type { RoomQuestion } from '@/lib/roomStore'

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
  const actual = await importOriginal<typeof import('@/lib/quizEngine')>()
  return { ...actual, loadQuestionsFromDB: vi.fn() }
})

import { loadQuestionsFromDB } from '@/lib/quizEngine'
import { registerQuizSocketHandlers } from '@/lib/socketQuizHandlers'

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

async function join(quizId: string, name: string, userId: string, matchId?: string) {
  const socket = await connectClient(port, userId)
  clients.push(socket)
  const joined = waitForEvent(socket, 'update-player-list')
  socket.emit('join-room', { quizId, name, userId, matchId })
  await joined
  return socket
}

// ─── Tests ──────────────────────────────────────────────────────────────────────

describe('registerQuizSocketHandlers — start-quiz', () => {
  it('start-quiz dikirim sebagai string polos (persis cara client asli emit) berhasil memuat soal pertama', async () => {
    mockPrisma.quiz.findUnique.mockResolvedValue({
      id: 'quiz1',
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    vi.mocked(loadQuestionsFromDB).mockResolvedValue([
      question({ id: 'q1' }),
      question({ id: 'q2' }),
    ])

    const host = await join('quiz1', 'Alice', 'alice')
    const guest = await join('quiz1', 'Bob', 'bob')

    const hostQuestion = waitForEvent(host, 'new-question')
    const guestQuestion = waitForEvent(guest, 'new-question')
    // Persis seperti app/quiz/[quizId]/page.tsx: emit string polos, bukan object.
    host.emit('start-quiz', 'quiz1')

    await expect(hostQuestion).resolves.toMatchObject({ index: 0 })
    await expect(guestQuestion).resolves.toMatchObject({ index: 0 })
  })

  it('non-host emit start-quiz/next-question tidak berefek', async () => {
    mockPrisma.quiz.findUnique.mockResolvedValue({
      id: 'quiz2',
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    vi.mocked(loadQuestionsFromDB).mockResolvedValue([question()])

    const host = await join('quiz2', 'Alice', 'alice')
    const guest = await join('quiz2', 'Bob', 'bob')
    void host

    guest.emit('start-quiz', 'quiz2')
    await expect(waitForEvent(guest, 'quiz-started', 500)).rejects.toThrow()
  })

  it('host disconnect di tengah lobby — pemain lain otomatis jadi host', async () => {
    mockPrisma.quiz.findUnique.mockResolvedValue({
      id: 'quiz3',
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    vi.mocked(loadQuestionsFromDB).mockResolvedValue([question()])

    const host = await join('quiz3', 'Alice', 'alice')
    const guest = await join('quiz3', 'Bob', 'bob')

    const guestSeesUpdate = waitForEvent(guest, 'update-player-list')
    host.disconnect()
    await guestSeesUpdate

    const started = waitForEvent(guest, 'quiz-started')
    guest.emit('start-quiz', 'quiz3')
    await expect(started).resolves.toBeDefined()
  })
})

describe('registerQuizSocketHandlers — resolusi quizId turnamen', () => {
  it('menyimpan QuizResult dengan Quiz.id asli, bukan Match.id, untuk room turnamen', async () => {
    mockPrisma.match.findUnique.mockImplementation(
      async (args: { include?: { competition?: boolean; participant1?: unknown } }) => {
        if (args.include?.competition) {
          return {
            id: 'match1',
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
    const host = await join('match1', 'Alice', 'alice', 'match1')

    const newQuestion = waitForEvent(host, 'new-question')
    host.emit('start-quiz', 'match1')
    await newQuestion

    const answered = waitForEvent(host, 'answer-result')
    host.emit('submit-answer', { quizId: 'match1', answerIndex: 0, questionIndex: 0 })
    await answered

    const finished = waitForEvent(host, 'quiz-finished')
    host.emit('next-question', 'match1') // satu-satunya soal — kuis selesai
    await finished

    expect(mockFinishQuizAttemptForUser).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'alice', quizId: 'realQuiz1' })
    )
  })
})

describe('registerQuizSocketHandlers — timer server-side', () => {
  it('menolak jawaban setelah deadline & auto-advance ke soal berikutnya tanpa aksi host', async () => {
    mockPrisma.quiz.findUnique.mockResolvedValue({
      id: 'quizTimer',
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    vi.mocked(loadQuestionsFromDB).mockResolvedValue([
      question({ id: 'q1', timeLimit: 1 }),
      question({ id: 'q2', timeLimit: 1 }),
    ])

    const host = await join('quizTimer', 'Alice', 'alice')

    const firstQuestion = waitForEvent(host, 'new-question')
    host.emit('start-quiz', 'quizTimer')
    await expect(firstQuestion).resolves.toMatchObject({ index: 0 })

    // Lewat deadline (1 detik) tapi sebelum grace auto-advance (+2 detik) habis.
    await sleep(1300)

    let answerReceived = false
    host.once('answer-result', () => {
      answerReceived = true
    })
    host.emit('submit-answer', { quizId: 'quizTimer', answerIndex: 0, questionIndex: 0 })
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
    mockPrisma.quiz.findUnique.mockResolvedValue({
      id: 'quizAbandoned',
      shuffleQuestions: false,
      shuffleOptions: false,
    })
    vi.mocked(loadQuestionsFromDB).mockResolvedValue([
      question({ id: 'q1', timeLimit: 1 }),
      question({ id: 'q2', timeLimit: 1 }),
    ])

    const host = await join('quizAbandoned', 'Alice', 'alice')
    const firstQuestion = waitForEvent(host, 'new-question')
    host.emit('start-quiz', 'quizAbandoned')
    await firstQuestion

    // Simulasikan langsung state "hantu" tanpa lewat disconnect handler asli
    // (persis bentuk korupsi yang ditemukan, bukan cuma "0 pemain").
    const raw = fakeRedisStore.get('room:quizAbandoned')
    expect(raw).toBeDefined()
    const room = JSON.parse(raw!)
    room.players = [{ id: 'ghost-socket-id-tidak-terhubung', name: 'Ghost' }]
    fakeRedisStore.set('room:quizAbandoned', JSON.stringify(room))

    // Lewat 1x siklus timeLimit+grace tanpa satu pun socket pemain yang
    // benar-benar terhubung ke server.
    await sleep(3500)

    expect(fakeRedisStore.has('room:quizAbandoned')).toBe(false)
  }, 10000)
})

describe('registerQuizSocketHandlers — join bersamaan', () => {
  it('dua pemain yang join bersamaan keduanya tercatat, dan hanya satu yang jadi host', async () => {
    const [alice, bob] = await Promise.all([
      join('quizConcurrent', 'Alice', 'alice'),
      join('quizConcurrent', 'Bob', 'bob'),
    ])

    // Helper join resolve saat event pertama diterima, jadi tunggu state final di store
    await vi.waitFor(
      () => {
        const room = JSON.parse(fakeRedisStore.get('room:quizConcurrent') ?? 'null')
        expect(room.players.map((p: { id: string }) => p.id).sort()).toEqual(
          [alice.id, bob.id].sort()
        )
        expect([alice.id, bob.id]).toContain(room.hostSocketId)
      },
      { timeout: 3000 }
    )
  }, 10000)
})
