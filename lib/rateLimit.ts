/**
 * Rate limiter sederhana berbasis Redis sliding window.
 * Menggunakan @upstash/redis -- cocok untuk Vercel serverless.
 *
 * Contoh: max 5 request per 60 detik per IP untuk endpoint login.
 */

import redis from './redis'

export interface RateLimitResult {
  success: boolean
  remaining: number
  resetAt: number
}

const redisConfigured = !!(
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
)

export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  if (!redisConfigured) {
    return { success: true, remaining: limit, resetAt: Date.now() + windowSeconds * 1000 }
  }

  const now = Date.now()
  const windowStart = now - windowSeconds * 1000
  const redisKey = `rl:${key}`

  const pipeline = redis.pipeline()
  pipeline.zremrangebyscore(redisKey, '-inf', windowStart)
  pipeline.zadd(redisKey, { score: now, member: `${now}-${Math.random()}` })
  pipeline.zcard(redisKey)
  pipeline.expire(redisKey, windowSeconds)

  const results = await pipeline.exec()
  const count = (results?.[2] as number) ?? 0

  return {
    success: count <= limit,
    remaining: Math.max(0, limit - count),
    resetAt: now + windowSeconds * 1000,
  }
}

export function rateLimitKey(
  req: { headers: { [key: string]: string | string[] | undefined } },
  prefix: string
): string {
  const forwarded = req.headers['x-forwarded-for']
  const ip = Array.isArray(forwarded) ? forwarded[0] : (forwarded?.split(',')[0] ?? 'unknown')
  return `${prefix}:${ip}`
}
