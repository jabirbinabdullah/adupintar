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
| Deploy           | Vercel + Neon + Upstash, atau server Linux (`docs/deploy-linux.md`)                                 |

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
    competitions/[id]/    # start, finish, match, invite, standings, sponsor, export, dll
    invite/[token]/       # accept undangan
    teams/                # create tim, branding, rekap kompetisi tim
    users/[userId]/       # follow
    notifications/        # list + mark read
    upload/               # avatar upload
    dev/                  # make-admin (dev-only)
    socket.ts             # Socket.io server
    feed.ts
    quizzes.ts
app/                      # App Router asli — semua route UI (page.tsx = Server Component async)
  layout.tsx, loading.tsx # Root layout & fallback streaming
  admin/                  # UI admin: categories, competitions, questions, quizzes, subscriptions, users
  team/                   # UI ketua tim: kuota, langganan, branding, kelola kompetisi tim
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
  subscription.ts         # Langganan Organizer: kuota, status efektif, branding
  competitionAccess.ts    # canManageCompetition (admin atau ketua tim penyelenggara)
  publicParticipant.ts    # select aman untuk data peserta yang sampai ke browser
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

## Pola UI

- **Badge status/tag:** jangan buat `Record<string, string>` warna baru di halaman. Semua warna status (kompetisi, match, duel, assessment, difficulty, dst) di-resolve dari satu sumber di `lib/badges.ts` (`STATUS_TONE`) lewat komponen `<StatusBadge status="IN_PROGRESS" label="..." />` (`components/StatusBadge.tsx`). Status baru yang belum ada di `STATUS_TONE` otomatis fallback ke tone `neutral` — tambahkan entrinya di `lib/badges.ts`, jangan hardcode warna di tempat pakai. Pakai `variant="tag"` untuk metadata inline padat (beberapa badge sebaris), default `variant="pill"` untuk badge berdiri sendiri.
- **Ikon:** jangan tambah karakter emoji mentah untuk ikon UI yang persisten (achievement, status, quick action, empty state) — renderingnya bergantung penuh pada font emoji perangkat dan bisa tampil kotak kosong. Tambahkan SVG baru di `components/icons.tsx` (stroke `currentColor`, viewBox `0 0 24 24`, mengikuti gaya ikon lonceng notifikasi yang sudah ada), lalu render langsung atau lewat `<EmojiIcon emoji="🔥" />` (`components/EmojiIcon.tsx`) kalau sumber datanya masih string emoji dari DB/katalog. Emoji yang benar-benar dipilih bebas oleh user (mis. ikon kategori soal di admin) boleh tetap emoji apa adanya.
- **Border radius:** `rounded-lg` untuk kontrol kecil (button, input, badge/tag padat), `rounded-xl` untuk card konten (competition card, list row, panel form), `rounded-2xl` untuk container besar (hero section, stat card dashboard, modal). Jangan pilih radius secara acak per komponen baru — ikuti tingkatan ini.
- **Lebar konten:** `NavbarWrapper` (`components/NavbarWrapper.tsx`) membungkus semua halaman dengan kolom `max-w-4xl` yang konsisten. Untuk halaman berisi tabel padat/leaderboard (banyak kolom, butuh ruang horizontal lebih), pakai `<NavbarWrapper wide>` (`max-w-6xl`) alih-alih menambah `max-w-*` sendiri di dalam halaman.
- **Kartu kompetisi:** render `Competition` selalu lewat `<CompetitionCard />` (`components/CompetitionCard.tsx`) — jangan hand-roll ulang row/card kompetisi di halaman baru, itu sumber drift visual (lihat riwayat: `/competitions` sempat py ulang versi polos sendiri).
- **Navbar mobile:** `components/Navbar.tsx` sudah collapse ke sheet menu di bawah breakpoint `md`. Kalau menambah item nav baru, tambahkan ke array `navItems` (dipakai bareng oleh render desktop & mobile) — jangan tambah `<Link>` manual cuma di satu sisi.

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
Variabel wajib: `DATABASE_URL`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`.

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

## Gerbang Keamanan

- Sebelum menganggap selesai perubahan apa pun pada `lib/auth.ts`, `pages/api/auth/**` (NextAuth), `pages/api/admin/**`, `app/admin/**`, atau `app/invite/**`, jalankan `/security-review` pada diff-nya dan perbaiki temuannya.
- Hal yang wajib dicek ulang: setiap API route admin tetap memeriksa `session.user.role === 'ADMIN'` di server (bukan hanya di UI), undangan hanya bisa diterima saat statusnya `PENDING` dan belum kedaluwarsa (`pages/api/invite/[token]/accept.ts`), dan tidak ada field `password` yang ikut terkirim.

## CI Lokal dan Pemindaian Rahasia

- Bukti "hijau" sebelum PR adalah `powershell -ExecutionPolicy Bypass -File scripts/ci-local.ps1` (Windows) atau `bash scripts/ci-local.sh` (Linux/macOS, termasuk sesi cloud). Workflow GitHub berjalan pada setiap pull request ke `master` (bisa juga manual); bila job tidak bisa jalan, gate lokal menjadi acuan.
- `.husky/pre-commit`, `scripts/ci-local.ps1`, dan `scripts/ci-local.sh` menjalankan gitleaks. Versi PowerShell butuh Docker Desktop menyala; hook pre-commit dan versi Bash memakai Docker bila daemon-nya berjalan, kalau tidak binary `gitleaks` native di `PATH`.
- Salah deteksi yang sudah diperiksa: beri komentar `gitleaks:allow` di barisnya, atau catat fingerprint-nya di `.gitleaksignore` untuk temuan di riwayat lama. Jangan lewati hook dengan `--no-verify`.

## Yang Harus Dihindari

- Jangan gunakan `any` di TypeScript
- Jangan simpan secret di kode — gunakan `.env`
- Jangan akses Prisma langsung — selalu lewat `lib/prisma.ts`
- Endpoint `/api/dev/make-admin` hanya boleh di environment development
- Jangan pindahkan `pages/api/socket.ts` (atau route API lain) ke App Router route handler — Socket.io custom server butuh Pages API runtime
- Jangan tambahkan route/query Prisma baru di `app/**/page.tsx` tanpa `loading.tsx` di direktori yang sama — tanpa itu klik navigasi akan terasa freeze sampai query selesai
- Jangan expose field `password` dari Prisma — selalu gunakan `select` yang eksplisit
