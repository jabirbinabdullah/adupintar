import { Redis } from '@upstash/redis'

// Singleton -- same pattern as lib/prisma.ts
// @upstash/redis menggunakan HTTP/REST, cocok untuk Vercel serverless

// eslint-disable-next-line no-var
declare global {
  var redis: Redis | undefined
}

function createRedisClient(): Redis {
  return new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL ?? '',
    token: process.env.UPSTASH_REDIS_REST_TOKEN ?? '',
  })
}

const redis = globalThis.redis ?? createRedisClient()
if (process.env.NODE_ENV !== 'production') globalThis.redis = redis

export default redis
