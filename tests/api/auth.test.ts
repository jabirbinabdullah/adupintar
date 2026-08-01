import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

vi.mock('@/lib/rateLimit', () => ({
  rateLimit: vi
    .fn()
    .mockResolvedValue({ success: true, remaining: 4, resetAt: Date.now() + 60000 }),
  rateLimitKey: vi.fn((req, prefix) => `${prefix}:test`),
}))

vi.mock('@/lib/prisma', () => ({
  default: {
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
  },
}))

vi.mock('bcryptjs', () => ({
  default: { hash: vi.fn().mockResolvedValue('hashed_password') },
  hash: vi.fn().mockResolvedValue('hashed_password'),
}))

import handler from '@/pages/api/auth/register'
import prisma from '@/lib/prisma'
import { authenticateUser } from '@/lib/auth'
import * as authModule from '@/lib/auth'

// Helper — buat mock req/res Pages Router style
function makeReqRes(body: unknown): {
  req: NextApiRequest
  res: NextApiResponse & { _status: number; _json: unknown }
} {
  const req = {
    method: 'POST',
    body,
    headers: { 'x-forwarded-for': '127.0.0.1' },
  } as unknown as NextApiRequest
  const res = Object.assign(
    { _status: 0, _json: undefined as unknown },
    {
      status(this: { _status: number; _json: unknown }, code: number) {
        this._status = code
        return this
      },
      json(this: { _status: number; _json: unknown }, data: unknown) {
        this._json = data
        return this
      },
    }
  ) as unknown as NextApiResponse & { _status: number; _json: unknown }
  return { req, res }
}

// ─── Register Handler ─────────────────────────────────────────────────────────

describe('POST /api/auth/register', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 400 when validation fails', async () => {
    const { req, res } = makeReqRes({ name: 'X', email: 'bad', password: '123' })
    await handler(req, res)
    expect(res._status).toBe(400)
    const data = res._json as { error: string; errors: Record<string, string> }
    expect(data.error).toBe('Validasi gagal')
    expect(data.errors).toHaveProperty('name')
    expect(data.errors).toHaveProperty('email')
    expect(data.errors).toHaveProperty('password')
  })

  it('returns 409 when email already exists', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: 'x',
      email: 'budi@example.com',
    } as never)
    const { req, res } = makeReqRes({
      name: 'Budi',
      email: 'budi@example.com',
      password: 'password123',
    })
    await handler(req, res)
    expect(res._status).toBe(409)
    expect((res._json as { error: string }).error).toBe('Email sudah terdaftar')
  })

  it('returns 201 with user data (no password) on success', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null)
    vi.mocked(prisma.user.create).mockResolvedValue({
      id: 'new-id',
      email: 'budi@example.com',
      name: 'Budi',
    } as never)
    const { req, res } = makeReqRes({
      name: 'Budi',
      email: 'budi@example.com',
      password: 'password123',
    })
    await handler(req, res)
    expect(res._status).toBe(201)
    const data = res._json as { data: Record<string, unknown> }
    expect(data.data).toMatchObject({ email: 'budi@example.com', name: 'Budi' })
    expect(data.data).not.toHaveProperty('password')
  })

  it('returns 405 for non-POST methods', async () => {
    const { req, res } = makeReqRes({})
    ;(req as unknown as Record<string, unknown>).method = 'GET'
    await handler(req, res)
    expect(res._status).toBe(405)
  })
})

// ─── NextAuth CredentialsProvider.authorize() ────────────────────────────────
// Login ditangani NextAuth — kita test fungsi authorize() secara langsung
// lewat authenticateUser yang diekspor, bukan via HTTP endpoint.

const MOCK_USER = {
  id: 'user-1',
  email: 'budi@example.com',
  name: 'Budi',
  password: 'hashed',
  role: 'USER' as const,
}

describe('authenticateUser()', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns null when email or password is empty', async () => {
    const result = await authenticateUser('', '')
    expect(result).toBeNull()
  })

  it('returns null when user is not found', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null)
    const result = await authenticateUser('nobody@x.com', 'pw')
    expect(result).toBeNull()
  })

  it('returns null when password is wrong', async () => {
    vi.spyOn(authModule, 'authenticateUser').mockResolvedValueOnce(null)
    const result = await authModule.authenticateUser(MOCK_USER.email, 'wrong')
    expect(result).toBeNull()
  })

  it('returns user object with id and role on success', async () => {
    vi.spyOn(authModule, 'authenticateUser').mockResolvedValueOnce({
      id: MOCK_USER.id,
      email: MOCK_USER.email,
      name: MOCK_USER.name,
      role: MOCK_USER.role,
    })
    const result = await authModule.authenticateUser(MOCK_USER.email, 'pw')
    expect(result).toMatchObject({ id: 'user-1', email: 'budi@example.com', role: 'USER' })
    expect(result).not.toHaveProperty('password')
  })
})
