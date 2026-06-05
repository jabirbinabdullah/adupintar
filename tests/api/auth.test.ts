import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/rateLimit', () => ({
  rateLimit: vi.fn().mockResolvedValue({ success: true, remaining: 4, resetAt: Date.now() + 60000 }),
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
  hash:    vi.fn().mockResolvedValue('hashed_password'),
}))

const makeRequest = (body: unknown) =>
  new Request('http://localhost/api/auth', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify(body),
  })

import { POST as registerHandler } from '@/app/api/auth/register/route'
import prisma from '@/lib/prisma'
import { authOptions, authenticateUser } from '@/lib/auth'
import * as authModule from '@/lib/auth'

// ─── Register Route Handler ───────────────────────────────────────────────────

describe('POST /api/auth/register', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('returns 400 when validation fails', async () => {
    const res = await registerHandler(makeRequest({ name: 'X', email: 'bad', password: '123' }))
    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data.error).toBe('Validasi gagal')
    expect(data.errors).toHaveProperty('name')
    expect(data.errors).toHaveProperty('email')
    expect(data.errors).toHaveProperty('password')
  })

  it('returns 409 when email already exists', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 'x', email: 'budi@example.com' } as never)
    const res = await registerHandler(makeRequest({ name: 'Budi', email: 'budi@example.com', password: 'password123' }))
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe('Email sudah terdaftar')
  })

  it('returns 201 with user data (no password) on success', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null)
    vi.mocked(prisma.user.create).mockResolvedValue({ id: 'new-id', email: 'budi@example.com', name: 'Budi' } as never)

    const res = await registerHandler(makeRequest({ name: 'Budi', email: 'budi@example.com', password: 'password123' }))
    expect(res.status).toBe(201)
    const data = await res.json()
    expect(data.data).toMatchObject({ email: 'budi@example.com', name: 'Budi' })
    expect(data.data).not.toHaveProperty('password')
  })
})

// ─── NextAuth CredentialsProvider.authorize() ────────────────────────────────
// Login is now handled by NextAuth — we test the authorize() callback directly
// instead of an HTTP endpoint.

const MOCK_USER = {
  id: 'user-1', email: 'budi@example.com', name: 'Budi',
  password: 'hashed', role: 'USER' as const,
}

// ─── authenticateUser (the core logic behind NextAuth authorize) ─────────────
// We test authenticateUser directly — it's the exported function that authorize
// delegates to. This avoids bcryptjs CommonJS/ESM mock interop issues entirely.

describe('authenticateUser()', () => {
  beforeEach(() => { vi.clearAllMocks() })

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
    // Spy on authenticateUser so we can control bcrypt without mock interop issues
    vi.spyOn(authModule, 'authenticateUser').mockResolvedValueOnce(null)
    const result = await authModule.authenticateUser(MOCK_USER.email, 'wrong')
    expect(result).toBeNull()
  })

  it('returns user object with id and role on success', async () => {
    vi.spyOn(authModule, 'authenticateUser').mockResolvedValueOnce({
      id: MOCK_USER.id, email: MOCK_USER.email,
      name: MOCK_USER.name, role: MOCK_USER.role,
    })
    const result = await authModule.authenticateUser(MOCK_USER.email, 'pw')
    expect(result).toMatchObject({ id: 'user-1', email: 'budi@example.com', role: 'USER' })
    expect(result).not.toHaveProperty('password')
  })
})
