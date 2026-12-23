import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createServer, type Server as HttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Server as SocketIOServer } from 'socket.io'
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client'
import type { RoomQuestion } from '@/lib/roomStore'
import type * as QuizEngineModule from '@/lib/quizEngine'
import type * as AssessmentModule from '@/lib/assessment'

// ─── Mock ─────────────────────────────────────────────────────────────────────
const { fakeRedisStore } = vi.hoisted(() => ({ fakeRedisStore: new Map<string, string>() }))

vi.mock('@/lib/redis', async () => {
  const { createFakeRedis } = await import('../helpers/fakeRedis')
  return { default: createFakeRedis(fakeRedisStore) }
})

// Baca userId + role terverifikasi dari query param handshake — tiap client
// test bisa "login" sebagai user/admin berbeda tanpa JWT sungguhan.
vi.mock('next-auth/jwt', () => ({
  getToken: vi.fn(async ({ req }: { req: { url?: string } }) => {
    const url = new URL(req.url ?? '', 'http://localhost')
    const token = url.searchParams.get('token')
    const role = url.searchParams.get('role') ?? 'USER'
    return token ? { sub: token, role } : null
  }),
}))

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    user: { findUnique: vi.fn() },
    assessment: { findUnique: vi.fn() },
    assessmentAttempt: { findUnique: vi.fn(), create: vi.fn() },
    assessmentAnswer: { createMany: vi.fn(), update: vi.fn() },
    assessmentQuestion: { count: vi.fn() },
    match: { findUnique: vi.fn(), update: vi.fn() },
    quiz: { findUnique: vi.fn() },
    $transaction: vi.fn(),
  },
}))
vi.mock('@/lib/prisma', () => ({ default: mockPrisma }))

vi.mock('@/lib/xp', () => ({ awardXp: vi.fn().mockResolvedValue(0) }))
vi.mock('@/lib/quizCompletion', () => ({ finishQuizAttemptForUser: vi.fn() }))
vi.mock('@/lib/quizEngine', async (importOriginal) => {
  const actual = await importOriginal<typeof QuizEngineModule>()
  return { ...actual, loadQuestionsFromDB: vi.fn() }
})

const { mockLoadAssessmentQuestions, mockFinishLiveAssessmentAttempt } = vi.hoisted(() => ({
  mockLoadAssessmentQuestions: vi.fn(),
  mockFinishLiveAssessmentAttempt: vi.fn(),
}))
// Sebagian asli: assessmentHasShortAnswer harus jalan beneran di atas mockPrisma.
vi.mock('@/lib/assessment', async (importOriginal) => {
  const actual = await importOriginal<typeof AssessmentModule>()
  return {
    ...actual,
    loadAssessmentQuestionsForRoom: mockLoadAssessmentQuestions,
    finishLiveAssessmentAttempt: mockFinishLiveAssessmentAttempt,
  }
})

import { registerQuizSocketHandlers } from '@/lib/socketQuizHandlers'

// ─── Fixtures & helpers ────────────────────────────────────────────────────────

// Id unik per test (diisi di beforeEach): disconnect dari test sebelumnya yang
// masih berjalan async tidak boleh menyentuh room milik test berikutnya.
let ASSESSMENT_ID = 'assess1'
const assessmentFixture = {
  id: ASSESSMENT_ID,
  status: 'PUBLISHED',
  windowStart: new Date(Date.now() - 60_000),
  windowEnd: new Date(Date.now() + 3600_000),
  durationMinutes: 30,
  targets: [{ kelasId: 'kelasA' }],
}

const question = (overrides: Partial<RoomQuestion> = {}): RoomQuestion => ({
  id: 'q1',
  content: 'Soal contoh',
  type: 'MULTIPLE_CHOICE',
  options: ['A', 'B'],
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

function connectClient(
  port: number,
  token: string,
  role: 'USER' | 'ADMIN' = 'USER'
): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const socket = ioClient(`http://localhost:${port}`, {
      query: { token, role },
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

// Tipe soal yang "ada di database" untuk ujian yang sedang dites.
let questionTypes: string[] = []

let httpServer: HttpServer
let port: number
let clients: ClientSocket[] = []

beforeEach(async () => {
  vi.clearAllMocks()
  fakeRedisStore.clear()
  ASSESSMENT_ID = `assess-${Math.random().toString(36).slice(2, 10)}`
  assessmentFixture.id = ASSESSMENT_ID
  clients = []
  ;({ httpServer, port } = await startServer())

  mockPrisma.$transaction.mockImplementation(async (arg: unknown) => {
    if (typeof arg === 'function') return (arg as (tx: typeof mockPrisma) => unknown)(mockPrisma)
    return Promise.all(arg as Promise<unknown>[])
  })
  mockPrisma.assessment.findUnique.mockResolvedValue(assessmentFixture)
  questionTypes = ['MULTIPLE_CHOICE']
  mockPrisma.assessmentQuestion.count.mockImplementation(
    async ({ where }: { where: { assessmentId: string; question: { type: string } } }) =>
      where.assessmentId === ASSESSMENT_ID
        ? questionTypes.filter((t) => t === where.question.type).length
        : 0
  )
  mockPrisma.assessmentAttempt.findUnique.mockResolvedValue(null)
  mockPrisma.assessmentAttempt.create.mockImplementation(
    async ({ data }: { data: { assessmentId: string; userId: string } }) => ({
      id: `attempt-${data.userId}`,
      ...data,
    })
  )
  mockPrisma.assessmentAnswer.createMany.mockResolvedValue({ count: 1 })
  mockPrisma.assessmentAnswer.update.mockResolvedValue({})
  mockFinishLiveAssessmentAttempt.mockResolvedValue({ score: 10, totalXp: 120, currentStreak: 3 })
})

afterEach(async () => {
  clients.forEach((c) => c.disconnect())
  await new Promise<void>((resolve) => httpServer.close(() => resolve()))
})

async function joinAsHost(): Promise<ClientSocket> {
  const admin = await connectClient(port, 'admin1', 'ADMIN')
  clients.push(admin)
  const ready = waitForEvent(admin, 'update-spectator-count')
  admin.emit('join-spectator', {
    quizId: ASSESSMENT_ID,
    name: 'Bu Guru',
    assessmentId: ASSESSMENT_ID,
  })
  await ready
  return admin
}

async function joinAsStudent(userId: string, name: string): Promise<ClientSocket> {
  const student = await connectClient(port, userId, 'USER')
  clients.push(student)
  const joined = waitForEvent(student, 'update-player-list')
  student.emit('join-room', { quizId: ASSESSMENT_ID, name, userId, assessmentId: ASSESSMENT_ID })
  await joined
  return student
}

// ─── Tests ──────────────────────────────────────────────────────────────────────

describe('registerQuizSocketHandlers — sesi ujian live: join & start', () => {
  it('admin jadi host, siswa eligible join, start-quiz bikin attempt & kirim assessment-attempt-assigned', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ kelasId: 'kelasA' })
    mockLoadAssessmentQuestions.mockResolvedValue([question({ id: 'q1' })])

    const admin = await joinAsHost()
    const student = await joinAsStudent('alice', 'Alice')

    const attemptAssigned = waitForEvent<{ attemptId: string }>(
      student,
      'assessment-attempt-assigned'
    )
    const newQuestion = waitForEvent(student, 'new-question')
    admin.emit('start-quiz', ASSESSMENT_ID)

    await expect(attemptAssigned).resolves.toEqual({ attemptId: 'attempt-alice' })
    await newQuestion

    expect(mockPrisma.assessmentAttempt.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ assessmentId: ASSESSMENT_ID, userId: 'alice' }),
      })
    )
    expect(mockPrisma.assessmentAnswer.createMany).toHaveBeenCalled()
  })

  it('siswa tidak eligible (kelas tidak match target) ditolak join', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ kelasId: 'kelasB' })

    const student = await connectClient(port, 'bob', 'USER')
    clients.push(student)
    const err = waitForEvent<string>(student, 'quiz-error')
    student.emit('join-room', {
      quizId: ASSESSMENT_ID,
      name: 'Bob',
      userId: 'bob',
      assessmentId: ASSESSMENT_ID,
    })
    await expect(err).resolves.toBeTruthy()
    await expect(waitForEvent(student, 'update-player-list', 300)).rejects.toThrow()
  })

  it('siswa yang sudah punya attempt ditolak join', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ kelasId: 'kelasA' })
    mockPrisma.assessmentAttempt.findUnique.mockResolvedValue({ id: 'existing-attempt' })

    const student = await connectClient(port, 'alice', 'USER')
    clients.push(student)
    const err = waitForEvent<string>(student, 'quiz-error')
    student.emit('join-room', {
      quizId: ASSESSMENT_ID,
      name: 'Alice',
      userId: 'alice',
      assessmentId: ASSESSMENT_ID,
    })
    await expect(err).resolves.toMatch(/sudah punya attempt/)
  })

  it('siswa yang join setelah sesi dimulai ditolak', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ kelasId: 'kelasA' })
    mockLoadAssessmentQuestions.mockResolvedValue([question({ id: 'q1' })])

    const admin = await joinAsHost()
    const alice = await joinAsStudent('alice', 'Alice')
    const started = waitForEvent(alice, 'new-question')
    admin.emit('start-quiz', ASSESSMENT_ID)
    await started

    const bob = await connectClient(port, 'bob', 'USER')
    clients.push(bob)
    const err = waitForEvent<string>(bob, 'quiz-error')
    bob.emit('join-room', {
      quizId: ASSESSMENT_ID,
      name: 'Bob',
      userId: 'bob',
      assessmentId: ASSESSMENT_ID,
    })
    await expect(err).resolves.toMatch(/sudah dimulai/)
  })

  it('non-admin join-spectator dengan assessmentId tidak jadi host', async () => {
    const nonAdmin = await connectClient(port, 'user1', 'USER')
    clients.push(nonAdmin)
    const err = waitForEvent<string>(nonAdmin, 'quiz-error')
    nonAdmin.emit('join-spectator', {
      quizId: ASSESSMENT_ID,
      name: 'Bukan Admin',
      assessmentId: ASSESSMENT_ID,
    })
    await expect(err).resolves.toMatch(/admin/i)
  })
})

describe('registerQuizSocketHandlers — sesi ujian live: jawaban disembunyikan dari siswa', () => {
  it('answer-result di-strip, jawaban tersimpan ke AssessmentAnswer, update-scores cuma ke host', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ kelasId: 'kelasA' })
    mockLoadAssessmentQuestions.mockResolvedValue([question({ id: 'q1', options: ['A', 'B'] })])

    const admin = await joinAsHost()
    const student = await joinAsStudent('alice', 'Alice')
    const newQuestion = waitForEvent(student, 'new-question')
    admin.emit('start-quiz', ASSESSMENT_ID)
    await newQuestion

    let studentGotScores = false
    student.once('update-scores', () => {
      studentGotScores = true
    })
    const hostScores = waitForEvent(admin, 'update-scores')
    const answerResult = waitForEvent<Record<string, unknown>>(student, 'answer-result')

    student.emit('submit-answer', { quizId: ASSESSMENT_ID, answerIndex: 0, questionIndex: 0 })

    const ar = await answerResult
    expect(ar).toEqual({ received: true, questionIndex: 0 })
    expect(ar.correct).toBeUndefined()
    expect(ar.yourScore).toBeUndefined()

    await hostScores
    await sleep(200)
    expect(studentGotScores).toBe(false)

    expect(mockPrisma.assessmentAnswer.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { attemptId_questionId: { attemptId: 'attempt-alice', questionId: 'q1' } },
        data: expect.objectContaining({ answer: 'A' }),
      })
    )
  })
})

describe('registerQuizSocketHandlers — sesi ujian live: selesai', () => {
  it('siswa dapat skor pribadi, host dapat ringkasan, finishLiveAssessmentAttempt terpanggil per siswa', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ kelasId: 'kelasA' })
    mockLoadAssessmentQuestions.mockResolvedValue([question({ id: 'q1' })])

    const admin = await joinAsHost()
    const student = await joinAsStudent('alice', 'Alice')
    const newQuestion = waitForEvent(student, 'new-question')
    admin.emit('start-quiz', ASSESSMENT_ID)
    await newQuestion

    const answered = waitForEvent(student, 'answer-result')
    student.emit('submit-answer', { quizId: ASSESSMENT_ID, answerIndex: 0, questionIndex: 0 })
    await answered

    const studentFinished = waitForEvent<{ score: number; totalXp: number; currentStreak: number }>(
      student,
      'quiz-finished'
    )
    const hostFinished = waitForEvent<{ participantCount: number }>(admin, 'quiz-finished')
    admin.emit('next-question', ASSESSMENT_ID) // satu-satunya soal — sesi selesai

    await expect(studentFinished).resolves.toEqual({ score: 10, totalXp: 120, currentStreak: 3 })
    await expect(hostFinished).resolves.toEqual({ participantCount: 1 })

    expect(mockFinishLiveAssessmentAttempt).toHaveBeenCalledWith('alice', 'attempt-alice', 'Alice')
  })
})

describe('registerQuizSocketHandlers — sesi ujian live: ujian berisi soal isian diblokir', () => {
  it('siswa ditolak join dengan alasan yang jelas', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ kelasId: 'kelasA' })
    questionTypes = ['MULTIPLE_CHOICE', 'SHORT_ANSWER']

    const student = await connectClient(port, 'alice', 'USER')
    clients.push(student)
    const err = waitForEvent<string>(student, 'quiz-error')
    student.emit('join-room', {
      quizId: ASSESSMENT_ID,
      name: 'Alice',
      userId: 'alice',
      assessmentId: ASSESSMENT_ID,
    })

    await expect(err).resolves.toMatch(/Isian Singkat/)
    await expect(waitForEvent(student, 'update-player-list', 300)).rejects.toThrow()
  })

  it('start-quiz ditolak kalau soal isian muncul setelah siswa join, tanpa membuat attempt', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ kelasId: 'kelasA' })
    mockLoadAssessmentQuestions.mockResolvedValue([question({ id: 'q1' })])

    const admin = await joinAsHost()
    const student = await joinAsStudent('alice', 'Alice')
    questionTypes = ['MULTIPLE_CHOICE', 'SHORT_ANSWER']

    const err = waitForEvent<string>(admin, 'quiz-error')
    const studentGotQuestion = waitForEvent(student, 'new-question', 500)
    admin.emit('start-quiz', ASSESSMENT_ID)

    await expect(err).resolves.toMatch(/Isian Singkat/)
    await expect(studentGotQuestion).rejects.toThrow()
    expect(mockPrisma.assessmentAttempt.create).not.toHaveBeenCalled()
  })
})
