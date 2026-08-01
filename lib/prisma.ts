import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

declare global {
  // eslint-disable-next-line no-var -- ambient global declarations require `var`, `let`/`const` are not valid here
  var prisma: PrismaClient | undefined
}

function createPrismaClient(): PrismaClient {
  // PrismaPg adalah adapter yang menghubungkan Prisma ke database PostgreSQL
  // menggunakan library 'pg' (driver resmi PostgreSQL untuk Node.js)
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL })
  return new PrismaClient({ adapter } as ConstructorParameters<typeof PrismaClient>[0])
}

// Singleton pattern — mencegah multiple koneksi saat hot reload di development
const client = globalThis.prisma ?? createPrismaClient()
if (process.env.NODE_ENV !== 'production') globalThis.prisma = client

export default client
