/**
 * Rate limiter sederhana berbasis Redis sliding window.
 * Menggunakan Redis yang sudah ada (ioredis) — tidak perlu dependency tambahan.
 *
 * Contoh: max 5 request per 60 detik per IP untuk endpoint login.
 */

import redis from './redis'

export interface RateLimitResult {
  success: boolean
  remaining: number
  resetAt: number
}

export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const now = Date.now()
  const windowStart = now - windowSeconds * 1000
  const redisKey = `rl:${key}`

  const pipeline = redis.pipeline()
  pipeline.zremrangebyscore(redisKey, '-inf', windowStart)
  pipeline.zadd(redisKey, now, `${now}-${Math.random()}`)
  pipeline.zcard(redisKey)
  pipeline.expire(redisKey, windowSeconds)

  const results = await pipeline.exec()
  const count = (results?.[2]?.[1] as number) ?? 0

  return {
    success: count <= limit,
    remaining: Math.max(0, limit - count),
    resetAt: now + windowSeconds * 1000,
  }
}

export function rateLimitKey(req: { headers: { [key: string]: string | string[] | undefined } }, prefix: string): string {
  const forwarded = req.headers['x-forwarded-for']
  const ip = Array.isArray(forwarded) ? forwarded[0] : (forwarded?.split(',')[0] ?? 'unknown')
  return `${prefix}:${ip}`
}
