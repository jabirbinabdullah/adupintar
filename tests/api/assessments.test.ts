import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest } from 'next'
import type { NextApiResponseServerIO } from '@/pages/api/socket'

// ─── Mock ─────────────────────────────────────────────────────────────────────
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/notifications', () => ({
  createNotifications: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/lib/prisma', () => ({
  default: {
    assessment: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    assessmentQuestion: {
      deleteMany: vi.fn(),
      createMany: vi.fn(),
      findMany: vi.fn(),
    },
    assessmentKelas: {
      deleteMany: vi.fn(),
      createMany: vi.fn(),
      findMany: vi.fn(),
    },
    question: { findMany: vi.fn() },
    kelas: { count: vi.fn() },
    user: { findMany: vi.fn() },
    $transaction: vi.fn(),
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import { createNotifications } from '@/lib/notifications'
import indexHandler from '@/pages/api/admin/assessments/index'
import idHandler from '@/pages/api/admin/assessments/[id]/index'
import questionsHandler from '@/pages/api/admin/assessments/[id]/questions'
import targetsHandler from '@/pages/api/admin/assessments/[id]/targets'
import publishHandler from '@/pages/api/admin/assessments/[id]/publish'
import closeHandler from '@/pages/api/admin/assessments/[id]/close'

const makeReqRes = (method: string, query: Record<string, string> = {}, body?: unknown) => {
  const req = { method, query, body: body ?? {} } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    socket: { server: { io: undefined } },
  } as unknown as NextApiResponseServerIO
  return { req, res }
}

const SESSION_USER = { id: 'user-1', role: 'USER' }
const SESSION_ADMIN = { id: 'admin-1', role: 'ADMIN' }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: unknown) => {
    return (fn as (tx: typeof prisma) => unknown)(prisma)
  })
})

describe('GET/POST /api/admin/assessments', () => {
  it('mengembalikan 401 jika tidak login', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)
    const { req, res } = makeReqRes('GET')
    await indexHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('mengembalikan 403 jika bukan admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_USER } as never)
    const { req, res } = makeReqRes('GET')
    await indexHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('menolak create jika windowStart >= windowEnd', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    const { req, res } = makeReqRes(
      'POST',
      {},
      {
        title: 'Ujian Harian Bab 3',
        type: 'HARIAN',
        windowStart: '2026-08-02T10:00:00.000Z',
        windowEnd: '2026-08-02T08:00:00.000Z',
        durationMinutes: 60,
      }
    )
    await indexHandler(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(prisma.assessment.create).not.toHaveBeenCalled()
  })

  it('membuat assessment shell dan mengembalikan 201', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    const created = { id: 'a1', title: 'Ujian Harian Bab 3' }
    vi.mocked(prisma.assessment.create).mockResolvedValue(created as never)

    const { req, res } = makeReqRes(
      'POST',
      {},
      {
        title: 'Ujian Harian Bab 3',
        type: 'HARIAN',
        windowStart: '2026-08-02T08:00:00.000Z',
        windowEnd: '2026-08-02T10:00:00.000Z',
        durationMinutes: 60,
      }
    )
    await indexHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(201)
    expect(res.json).toHaveBeenCalledWith({ data: created })
  })
})

describe('PATCH/DELETE /api/admin/assessments/[id]', () => {
  it('menolak update jika hasil window tidak valid', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({
      id: 'a1',
      windowStart: new Date('2026-08-02T08:00:00.000Z'),
      windowEnd: new Date('2026-08-02T10:00:00.000Z'),
    } as never)

    const { req, res } = makeReqRes(
      'PATCH',
      { id: 'a1' },
      { windowStart: '2026-08-02T12:00:00.000Z' }
    )
    await idHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
    expect(prisma.assessment.update).not.toHaveBeenCalled()
  })

  it('menolak hapus jika status bukan DRAFT', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({
      id: 'a1',
      status: 'PUBLISHED',
      _count: { attempts: 0 },
    } as never)

    const { req, res } = makeReqRes('DELETE', { id: 'a1' })
    await idHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
    expect(prisma.assessment.delete).not.toHaveBeenCalled()
  })

  it('menolak hapus jika sudah ada attempt', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({
      id: 'a1',
      status: 'DRAFT',
      _count: { attempts: 2 },
    } as never)

    const { req, res } = makeReqRes('DELETE', { id: 'a1' })
    await idHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
    expect(prisma.assessment.delete).not.toHaveBeenCalled()
  })

  it('menghapus assessment DRAFT tanpa attempt', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({
      id: 'a1',
      status: 'DRAFT',
      _count: { attempts: 0 },
    } as never)
    vi.mocked(prisma.assessment.delete).mockResolvedValue({} as never)

    const { req, res } = makeReqRes('DELETE', { id: 'a1' })
    await idHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
  })
})

describe('PUT /api/admin/assessments/[id]/questions', () => {
  it('menolak jika assessment sudah punya attempt', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({
      id: 'a1',
      _count: { attempts: 3 },
    } as never)

    const { req, res } = makeReqRes('PUT', { id: 'a1' }, { questions: [{ questionId: 'q1' }] })
    await questionsHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('menerima soal SHORT_ANSWER (butuh penilaian manual, bukan ditolak)', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({
      id: 'a1',
      _count: { attempts: 0 },
    } as never)
    vi.mocked(prisma.question.findMany).mockResolvedValue([
      { id: 'q1', type: 'SHORT_ANSWER' },
    ] as never)
    vi.mocked(prisma.assessmentQuestion.findMany).mockResolvedValue([
      { order: 1, questionId: 'q1' },
    ] as never)

    const { req, res } = makeReqRes('PUT', { id: 'a1' }, { questions: [{ questionId: 'q1' }] })
    await questionsHandler(req, res)

    expect(prisma.assessmentQuestion.createMany).toHaveBeenCalledWith({
      data: [{ assessmentId: 'a1', questionId: 'q1', points: null, order: 1 }],
    })
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it('menyimpan daftar soal MC/TF dengan urutan sesuai array', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({
      id: 'a1',
      _count: { attempts: 0 },
    } as never)
    vi.mocked(prisma.question.findMany).mockResolvedValue([
      { id: 'q1', type: 'MULTIPLE_CHOICE' },
      { id: 'q2', type: 'TRUE_FALSE' },
    ] as never)
    vi.mocked(prisma.assessmentQuestion.findMany).mockResolvedValue([
      { order: 1, questionId: 'q1' },
      { order: 2, questionId: 'q2' },
    ] as never)

    const { req, res } = makeReqRes(
      'PUT',
      { id: 'a1' },
      { questions: [{ questionId: 'q1' }, { questionId: 'q2' }] }
    )
    await questionsHandler(req, res)

    expect(prisma.assessmentQuestion.createMany).toHaveBeenCalledWith({
      data: [
        { assessmentId: 'a1', questionId: 'q1', points: null, order: 1 },
        { assessmentId: 'a1', questionId: 'q2', points: null, order: 2 },
      ],
    })
    expect(res.status).toHaveBeenCalledWith(200)
  })
})

describe('PUT /api/admin/assessments/[id]/targets', () => {
  it('menolak jika ada kelasId yang tidak ditemukan', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({ id: 'a1' } as never)
    vi.mocked(prisma.kelas.count).mockResolvedValue(1 as never)

    const { req, res } = makeReqRes('PUT', { id: 'a1' }, { kelasIds: ['k1', 'k-ghost'] })
    await targetsHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
    expect(prisma.assessmentKelas.createMany).not.toHaveBeenCalled()
  })

  it('menyimpan target kelas', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({ id: 'a1' } as never)
    vi.mocked(prisma.kelas.count).mockResolvedValue(2 as never)
    vi.mocked(prisma.assessmentKelas.findMany).mockResolvedValue([] as never)

    const { req, res } = makeReqRes('PUT', { id: 'a1' }, { kelasIds: ['k1', 'k2'] })
    await targetsHandler(req, res)

    expect(prisma.assessmentKelas.createMany).toHaveBeenCalledWith({
      data: [
        { assessmentId: 'a1', kelasId: 'k1' },
        { assessmentId: 'a1', kelasId: 'k2' },
      ],
    })
    expect(res.status).toHaveBeenCalledWith(200)
  })
})

describe('POST /api/admin/assessments/[id]/publish', () => {
  it('menolak publikasi tanpa soal', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({
      id: 'a1',
      status: 'DRAFT',
      _count: { questions: 0 },
      targets: [{ kelas: { id: 'k1' } }],
    } as never)

    const { req, res } = makeReqRes('POST', { id: 'a1' })
    await publishHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
    expect(prisma.assessment.update).not.toHaveBeenCalled()
  })

  it('menolak publikasi tanpa kelas target', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({
      id: 'a1',
      status: 'DRAFT',
      _count: { questions: 5 },
      targets: [],
    } as never)

    const { req, res } = makeReqRes('POST', { id: 'a1' })
    await publishHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('mempublikasikan dan mengirim notifikasi ke siswa kelas target', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({
      id: 'a1',
      title: 'Ujian Harian Bab 3',
      status: 'DRAFT',
      _count: { questions: 5 },
      targets: [{ kelas: { id: 'k1' } }],
    } as never)
    vi.mocked(prisma.assessment.update).mockResolvedValue({
      id: 'a1',
      status: 'PUBLISHED',
    } as never)
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: 'u1' }, { id: 'u2' }] as never)

    const { req, res } = makeReqRes('POST', { id: 'a1' })
    await publishHandler(req, res)

    expect(prisma.assessment.update).toHaveBeenCalledWith({
      where: { id: 'a1' },
      data: { status: 'PUBLISHED' },
    })
    expect(createNotifications).toHaveBeenCalledWith(
      ['u1', 'u2'],
      'ASSESSMENT_PUBLISHED',
      expect.stringContaining('Ujian Harian Bab 3'),
      undefined,
      '/assessments/a1'
    )
    expect(res.status).toHaveBeenCalledWith(200)
  })
})

describe('POST /api/admin/assessments/[id]/close', () => {
  it('menolak tutup jika status bukan PUBLISHED', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({
      id: 'a1',
      status: 'DRAFT',
    } as never)

    const { req, res } = makeReqRes('POST', { id: 'a1' })
    await closeHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('menutup assessment PUBLISHED', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: SESSION_ADMIN } as never)
    vi.mocked(prisma.assessment.findUnique).mockResolvedValue({
      id: 'a1',
      status: 'PUBLISHED',
    } as never)
    vi.mocked(prisma.assessment.update).mockResolvedValue({ id: 'a1', status: 'CLOSED' } as never)

    const { req, res } = makeReqRes('POST', { id: 'a1' })
    await closeHandler(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
  })
})
