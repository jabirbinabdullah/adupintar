# Adu Pintar — Konteks Project untuk Claude Code

## Gambaran Umum

Platform kuis multiplayer real-time dan manajemen kompetisi tim/individu. Versi saat ini: **v1.2.0**.

## Tech Stack

| Layer            | Teknologi                                                                                           |
| ---------------- | --------------------------------------------------------------------------------------------------- |
| Framework        | Next.js 14 — App Router (UI) + Pages Router (API only, lihat [Keputusan Router](#keputusan-router)) |
| Language         | TypeScript strict mode                                                                              |
| Database         | PostgreSQL via Prisma ORM (hosted: Neon)                                                            |
| Auth             | NextAuth.js 4 — Credentials + Google + Facebook OAuth                                               |
| Real-time        | Socket.io 4.x (server custom di `pages/api/socket.ts`)                                              |
| State Socket     | Redis via Upstash (`lib/redis.ts`, `lib/roomStore.ts`)                                              |
| Styling          | Tailwind CSS 4                                                                                      |
| Validasi         | Zod 4 — semua API route wajib validasi input                                                        |
| Upload           | Cloudinary (avatar user & gambar soal)                                                              |
| Email            | Nodemailer via SMTP (undangan kompetisi)                                                            |
| Error monitoring | Sentry                                                                                              |
| Testing          | Vitest + Testing Library                                                                            |
| Deploy           | Vercel + Neon + Upstash                                                                             |

## Keputusan Router

**Hybrid**: seluruh UI ada di `app/` (App Router asli — tiap `app/**/page.tsx` adalah async Server Component, bukan komponen yang di-import), sementara `pages/api/` tetap dipakai khusus untuk API routes karena Socket.io custom server butuh Pages API runtime dan tidak bisa jalan sebagai App Router route handler.

Kedua router ini hidup berdampingan tanpa konflik: App Router menangani semua route UI (`/`, `/competitions`, `/admin/*`, dst.), Pages Router hanya menangani `/api/*` (termasuk `pages/api/socket.ts`). Tidak ada file `.tsx` UI di `pages/` — jangan tambahkan `getServerSideProps` di sana, itu pola App Router lama yang sudah tidak dipakai.

`getServerSession(authOptions)` dipanggil langsung di Server Component (tanpa `req`/`res`) — lihat [Pola Auth](#pola-auth).

**Penting untuk performa:** karena semua halaman adalah Server Component yang query Prisma langsung saat render, setiap route dengan query harus punya `loading.tsx` di direktori yang sama supaya Next.js bisa streaming fallback instan alih-alih memblokir klik navigasi sampai query selesai (lihat `components/skeletons/Skeleton.tsx` untuk primitive yang sudah ada).

## Struktur Direktori

```
pages/
  api/                    # API routes Next.js (satu-satunya isi pages/ — tidak ada .tsx UI)
    auth/
      [...nextauth].ts    # NextAuth handler
      register.ts         # Registrasi manual
    admin/                # Endpoint khusus admin (stats, ban, soal, dll)
    competitions/[id]/    # start, finish, match, invite, standings, dll
    invite/[token]/       # accept undangan
    teams/                # create tim
    users/[userId]/       # follow
    notifications/        # list + mark read
    upload/               # avatar upload
    dev/                  # make-admin (dev-only)
    socket.ts             # Socket.io server
    feed.ts
    quizzes.ts
app/                      # App Router asli — semua route UI (page.tsx = Server Component async)
  layout.tsx, loading.tsx # Root layout & fallback streaming
  admin/                  # UI admin: categories, competitions, questions, quizzes, users
  competitions/[id]/      # UI detail kompetisi: chat, live match, invite, share
  profile/                # UI profil & upload avatar
  quiz/[quizId]/          # UI sesi kuis real-time (client component, socket.io)
  leaderboard/, feed/     # UI sosial
  login/, register/       # UI auth
components/               # Komponen reusable lintas halaman
  skeletons/               # Primitive skeleton untuk loading.tsx tiap route
lib/
  prisma.ts               # Singleton Prisma client
  auth.ts                 # authOptions NextAuth (Credentials + Google + Facebook)
  redis.ts                # Upstash Redis client
  roomStore.ts            # State room Socket.io di Redis
  schemas.ts              # Zod schemas yang dipakai bersama
  rateLimit.ts            # Rate limiting via Redis
  cloudinary.ts           # Cloudinary config
  email.ts                # Nodemailer / kirim undangan
  notifications.ts        # Helper buat notifikasi Prisma
  shareImage.ts           # Generate OG image via Cloudinary
  validate.ts             # Helper Zod untuk API handler
  activity.ts             # Helper ActivityFeed
  auth.ts                 # NextAuth authOptions
hooks/
  useSocket.ts            # Hook Socket.io client
types/
  index.ts                # Tipe domain utama
  next-auth.d.ts          # Augmentasi session NextAuth (user.id, user.role)
prisma/
  schema.prisma           # Skema PostgreSQL
  migrations/             # Riwayat migrasi
tests/
  api/                    # Integration test API routes
  components/             # Unit test komponen
  unit/                   # Unit test non-React (schema, util)
  setup.ts                # Setup Vitest global
  __mocks__/              # Mock prisma adapter untuk test
```

## Path Aliases

- `@/components/*` → `components/*`
- `@/lib/*` → `lib/*`
- `@/hooks/*` → `hooks/*`
- `@/types/*` → `types/*`

## Konvensi Kode

- **Bahasa komentar & UI:** Bahasa Indonesia
- **TypeScript:** tidak boleh `any` — gunakan tipe tepat atau `unknown`
- **Import tipe:** selalu `import type { ... }`
- **Prisma:** akses hanya lewat `import prisma from '@/lib/prisma'`
- **Validasi:** semua API route wajib validasi input dengan Zod (schema di `lib/schemas.ts` atau inline)
- **Auth check:** di Server Component (`app/**/page.tsx`) → `getServerSession(authOptions)`; di API route (`pages/api/**`) → `getServerSession(req, res, authOptions)`
- **Response format:** selalu `{ data }` atau `{ error: string }`
- **Secret:** tidak boleh ada di kode — gunakan `.env`

## Pola Auth

```ts
// Cek session di Server Component (app/**/page.tsx)
import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'

export default async function Page() {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')
  // session.user.id, session.user.role tersedia
}

// Cek session di API route (pages/api/**)
const session = await getServerSession(req, res, authOptions)
if (!session) return res.status(401).json({ error: 'Tidak terautentikasi' })
if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })
```

## Pola Socket.io

State room disimpan di Redis via `lib/roomStore.ts`. Server Socket.io berjalan di `pages/api/socket.ts` sebagai custom server. Client menggunakan hook `useSocket` dari `hooks/useSocket.ts`.

## Environment Variables

Lihat `.env.example` untuk development lokal dan `.env.production.example` untuk production.
Variabel wajib: `DATABASE_URL`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, `REDIS_URL`.

## Perintah Umum

```bash
npm run dev             # dev server di port 3000
npm run build           # production build
npm run lint            # ESLint
npm run type-check      # TypeScript check tanpa emit
npm run format          # Prettier format semua file
npm test                # Vitest run sekali
npm run test:watch      # Vitest watch mode
npm run test:coverage   # Vitest + coverage report

npx prisma studio                          # GUI database
npx prisma migrate dev --name <nama>       # buat migration baru
npx prisma generate                        # regenerate Prisma client
```

## Yang Harus Dihindari

- Jangan gunakan `any` di TypeScript
- Jangan simpan secret di kode — gunakan `.env`
- Jangan akses Prisma langsung — selalu lewat `lib/prisma.ts`
- Endpoint `/api/dev/make-admin` hanya boleh di environment development
- Jangan pindahkan `pages/api/socket.ts` (atau route API lain) ke App Router route handler — Socket.io custom server butuh Pages API runtime
- Jangan tambahkan route/query Prisma baru di `app/**/page.tsx` tanpa `loading.tsx` di direktori yang sama — tanpa itu klik navigasi akan terasa freeze sampai query selesai
- Jangan expose field `password` dari Prisma — selalu gunakan `select` yang eksplisit
