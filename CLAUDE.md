# Adu Pintar — Konteks Project untuk Claude Code

## Gambaran Umum
Platform kuis multiplayer real-time dan manajemen kompetisi tim/individu. Dibangun sebagai project latihan Next.js fullstack.

## Tech Stack
- **Framework:** Next.js 13.4 (Pages Router), TypeScript strict mode
- **Database:** SQLite (dev) via Prisma ORM — akan migrasi ke PostgreSQL di Fase 1
- **Auth:** JWT manual di HTTP-only cookie + bcryptjs
- **Real-time:** Socket.io 4.x (server & client)
- **Styling:** Inline CSS saat ini — akan migrasi ke Tailwind di Fase 1

## Struktur Direktori
```
pages/
  api/          # API routes Next.js
    auth/       # login.ts, register.ts
    competitions/
    teams/
    dev/        # endpoint dev-only (make-admin)
  admin/        # halaman admin
  competitions/ # halaman kompetisi
  quiz/         # halaman kuis real-time
components/     # QuizCard, Leaderboard
hooks/          # useSocket
lib/            # prisma singleton
prisma/         # schema + migrations
```

## Path Aliases
- `@/components/*` → `components/*`
- `@/lib/*` → `lib/*`
- `@/hooks/*` → `hooks/*`
- `@/types/*` → `types/*`

## Konvensi Kode
- Bahasa komentar & UI: **Bahasa Indonesia**
- Semua API route harus validasi input dengan **Zod** (akan ditambahkan di Fase 1)
- Auth check via `getServerSideProps` + verifikasi JWT cookie
- Prisma client diakses via singleton di `lib/prisma.ts`
- Jangan commit file `.env`

## Database Models Utama
`User` → `Team` (many-to-one) → `Competition` → `Registration` → `Match` / `LeagueStanding`

## Roadmap
Lihat `ROADMAP.md`. Saat ini di **Fase 1 (Fondasi)** — belum ada Zod, belum ada PostgreSQL, belum ada Tailwind.

## Perintah Umum
```bash
npm run dev        # development server
npx prisma studio  # GUI database
npx prisma migrate dev --name <nama>  # buat migration baru
```

## Yang Harus Dihindari
- Jangan gunakan `any` di TypeScript
- Jangan simpan secret di kode — gunakan `.env`
- Jangan akses Prisma client langsung, selalu lewat `lib/prisma.ts`
- Endpoint `/api/dev/make-admin` hanya boleh diakses di environment development
