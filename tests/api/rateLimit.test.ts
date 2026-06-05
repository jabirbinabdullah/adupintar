import { describe, it, expect, vi, beforeEach } from 'vitest'

const { mockExec, mockPipeline } = vi.hoisted(() => {
  const mockExec = vi.fn()
  const mockPipeline = vi.fn(() => ({
    zremrangebyscore: vi.fn().mockReturnThis(),
    zadd: vi.fn().mockReturnThis(),
    zcard: vi.fn().mockReturnThis(),
    expire: vi.fn().mockReturnThis(),
    exec: mockExec,
  }))
  return { mockExec, mockPipeline }
})

vi.mock('@/lib/redis', () => ({
  default: { pipeline: mockPipeline },
}))

import { rateLimit, rateLimitKey } from '@/lib/rateLimit'

describe('rateLimit()', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('returns success=true ketika di bawah batas', async () => {
    mockExec.mockResolvedValue([[null, 1], [null, 1], [null, 3], [null, 1]])
    const result = await rateLimit('test:ip', 5, 60)
    expect(result.success).toBe(true)
    expect(result.remaining).toBe(2)
  })

  it('returns success=false ketika melebihi batas', async () => {
    mockExec.mockResolvedValue([[null, 0], [null, 1], [null, 6], [null, 1]])
    const result = await rateLimit('test:ip', 5, 60)
    expect(result.success).toBe(false)
    expect(result.remaining).toBe(0)
  })

  it('returns success=true tepat di batas', async () => {
    mockExec.mockResolvedValue([[null, 0], [null, 1], [null, 5], [null, 1]])
    const result = await rateLimit('test:ip', 5, 60)
    expect(result.success).toBe(true)
    expect(result.remaining).toBe(0)
  })
})

describe('rateLimitKey()', () => {
  it('mengambil IP dari header x-forwarded-for', () => {
    const req = { headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' } }
    expect(rateLimitKey(req, 'login')).toBe('login:1.2.3.4')
  })

  it('fallback ke unknown jika tidak ada header', () => {
    const req = { headers: {} }
    expect(rateLimitKey(req, 'register')).toBe('register:unknown')
  })
})
