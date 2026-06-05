import Redis from 'ioredis'

// eslint-disable-next-line no-var
declare global {
  var redis: Redis | undefined
}

// Singleton — same pattern as lib/prisma.ts
// Prevents multiple connections during Next.js hot-reload in development
function createRedisClient(): Redis {
  const client = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', {
    // Retry up to 3 times with 500ms delay — avoids crash if Redis restarts
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => (times <= 3 ? 500 : null),
    lazyConnect: true,
  })

  client.on('error', (err) => {
    // Log but don't crash — quiz falls back gracefully if Redis is down
    console.error('[Redis] connection error:', err.message)
  })

  return client
}

const redis = globalThis.redis ?? createRedisClient()
if (process.env.NODE_ENV !== 'production') globalThis.redis = redis

export default redis
