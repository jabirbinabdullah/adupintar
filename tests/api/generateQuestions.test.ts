import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/ai', () => ({
  generateQuestions: vi.fn(),
  DeepSeekApiError: class DeepSeekApiError extends Error {},
  AiFormatError: class AiFormatError extends Error {},
}))
vi.mock('@/lib/prisma', () => ({
  default: {
    category: { findUnique: vi.fn() },
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import { generateQuestions, DeepSeekApiError, AiFormatError } from '@/lib/ai'
import handler from '@/pages/api/admin/questions/generate'

const makeReqRes = (method: string, body?: unknown) => {
  const req = { method, query: {}, body: body ?? {}, headers: {} } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as NextApiResponse
  return { req, res }
}

const ADMIN_SESSION = { user: { id: 'admin-1', name: 'Admin', role: 'ADMIN' } }
const VALID_BODY = {
  topic: 'Geografi Indonesia',
  categoryId: 'cat-1',
  difficulty: 'EASY',
  type: 'MULTIPLE_CHOICE',
  count: 3,
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.category.findUnique).mockResolvedValue({
    id: 'cat-1',
    name: 'Geografi',
  } as never)
})

describe('POST /api/admin/questions/generate', () => {
  it('401 tanpa session', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null as never)
    const { req, res } = makeReqRes('POST', VALID_BODY)
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('403 jika bukan admin', async () => {
    vi.mocked(getServerSession).mockResolvedValue({
      user: { id: 'u1', name: 'X', role: 'USER' },
    } as never)
    const { req, res } = makeReqRes('POST', VALID_BODY)
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('400 jika body tidak valid', async () => {
    vi.mocked(getServerSession).mockResolvedValue(ADMIN_SESSION as never)
    const { req, res } = makeReqRes('POST', { ...VALID_BODY, count: 0 })
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('400 jika kategori tidak ditemukan', async () => {
    vi.mocked(getServerSession).mockResolvedValue(ADMIN_SESSION as never)
    vi.mocked(prisma.category.findUnique).mockResolvedValue(null)
    const { req, res } = makeReqRes('POST', VALID_BODY)
    await handler(req, res)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(generateQuestions).not.toHaveBeenCalled()
  })

  it('200 + meneruskan hasil generateQuestions apa adanya', async () => {
    vi.mocked(getServerSession).mockResolvedValue(ADMIN_SESSION as never)
    const questions = [
      {
        content: 'Q',
        type: 'MULTIPLE_CHOICE',
        options: ['A', 'B', 'C', 'D'],
        correctAnswer: '0',
        explanation: 'x',
        difficulty: 'EASY',
        points: 1,
      },
    ]
    vi.mocked(generateQuestions).mockResolvedValue(questions as never)

    const { req, res } = makeReqRes('POST', VALID_BODY)
    await handler(req, res)

    expect(generateQuestions).toHaveBeenCalledWith({
      topic: 'Geografi Indonesia',
      categoryName: 'Geografi',
      difficulty: 'EASY',
      type: 'MULTIPLE_CHOICE',
      count: 3,
    })
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({
      data: { questions, categoryId: 'cat-1', category: 'Geografi' },
    })
  })

  it('502 saat generateQuestions melempar DeepSeekApiError', async () => {
    vi.mocked(getServerSession).mockResolvedValue(ADMIN_SESSION as never)
    vi.mocked(generateQuestions).mockRejectedValue(new DeepSeekApiError('DeepSeek API error'))

    const { req, res } = makeReqRes('POST', VALID_BODY)
    await handler(req, res)

    expect(res.status).toHaveBeenCalledWith(502)
    expect(res.json).toHaveBeenCalledWith({ error: 'DeepSeek API error. Coba lagi.' })
  })

  it('500 saat generateQuestions melempar AiFormatError', async () => {
    vi.mocked(getServerSession).mockResolvedValue(ADMIN_SESSION as never)
    vi.mocked(generateQuestions).mockRejectedValue(
      new AiFormatError('Format respons AI tidak valid')
    )

    const { req, res } = makeReqRes('POST', VALID_BODY)
    await handler(req, res)

    expect(res.status).toHaveBeenCalledWith(500)
    expect(res.json).toHaveBeenCalledWith({ error: 'Format respons AI tidak valid' })
  })

  it('500 generik saat error lain (mis. JSON.parse gagal)', async () => {
    vi.mocked(getServerSession).mockResolvedValue(ADMIN_SESSION as never)
    vi.mocked(generateQuestions).mockRejectedValue(new SyntaxError('Unexpected token'))

    const { req, res } = makeReqRes('POST', VALID_BODY)
    await handler(req, res)

    expect(res.status).toHaveBeenCalledWith(500)
    expect(res.json).toHaveBeenCalledWith({ error: 'Gagal generate soal. Coba lagi.' })
  })
})
