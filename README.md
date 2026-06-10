# Adu Pintar

Platform kuis multiplayer real-time dan manajemen kompetisi tim/individu. Dibangun sebagai project latihan Next.js fullstack.

## Tech Stack

| Kategori    | Teknologi                                       |
| ----------- | ----------------------------------------------- |
| Framework   | Next.js 14.2 (App Router + Pages Router)        |
| Database    | PostgreSQL via Prisma ORM                       |
| Auth        | NextAuth.js 4.x — JWT + Google/Facebook OAuth   |
| Real-time   | Socket.io 4.x                                   |
| Styling     | Tailwind CSS 4.x                                |
| Storage     | Cloudinary (avatar, poster kompetisi, OG image) |
| Cache/State | Redis (Socket.io room state, rate limiting)     |
| Testing     | Vitest 4.x + @testing-library/react             |

## Cara Menjalankan

### Prasyarat

- Node.js 18+
- PostgreSQL (lokal atau cloud)
- Redis (lokal atau cloud)
- Akun Cloudinary
- Akun Google & Facebook (untuk OAuth, opsional)

### Setup

```bash
# Install dependencies
npm install

# Salin env vars dan isi nilainya
cp .env.example .env

# Jalankan migrasi database
npx prisma migrate dev

# Jalankan dev server (port 3000)
npm run dev
```

Buka `http://localhost:3000`.

### Variabel Lingkungan Wajib

```env
DATABASE_URL=postgresql://...
NEXTAUTH_SECRET=...
NEXTAUTH_URL=http://localhost:3000
REDIS_URL=redis://...
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
```

Untuk OAuth (opsional):

```env
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
FACEBOOK_CLIENT_ID=...
FACEBOOK_CLIENT_SECRET=...
```

## Fitur

### Kompetisi & Tim

- Tiga jenis kompetisi: Individu, Tim, dan Kuis
- Pendaftaran, jadwal match, dan klasemen liga
- Chat real-time per kompetisi
- Share hasil dengan OG image (Twitter/X + copy link)
- Upload poster kompetisi (rasio 16:9, via Cloudinary)

### Kuis Real-time

- Room kuis via Socket.io — pemain join, jawab soal, skor tersimpan otomatis
- Timer countdown client-side
- Resolusi otomatis match kuis saat kuis selesai

### Autentikasi

- Register/login dengan email+password (bcryptjs)
- Login dengan Google atau Facebook (OAuth)
- User yang di-ban diblokir saat login
- Rate limiting pada endpoint login & register (Redis sliding window)

### Profil & Sosial

- Upload avatar (Cloudinary)
- Follow/unfollow antar pengguna
- Feed aktivitas: daftar kompetisi, main kuis, menang match
- Leaderboard global dengan tombol Follow

### Admin Dashboard (`/admin`)

- Metrik platform: user, kompetisi, match, pendaftaran
- Grafik bar aktivitas 7 hari
- Manajemen user: filter, ban/unban, reset password
- Manajemen kompetisi

### Notifikasi

- Notifikasi real-time via Socket.io (match dimulai, hasil kuis, dll.)

## Struktur Direktori

```
app/                    # App Router — halaman UI
  page.tsx              # Homepage (hero, kompetisi, kuis, statistik)
  admin/                # Dashboard admin
  competitions/[id]/    # Detail kompetisi + chat + share
  feed/                 # Feed aktivitas
  leaderboard/          # Leaderboard global
  login/ register/      # Auth + OAuth
  profile/              # Profil user
pages/api/              # Pages Router — hanya API routes
  socket.ts             # Socket.io handler (wajib Pages Router)
  auth/                 # NextAuth handler
  competitions/         # CRUD + aksi kompetisi
  admin/                # Endpoint admin
  users/[userId]/       # Follow/unfollow
  feed.ts               # Feed API
lib/                    # Utilities & helpers
  auth.ts               # Konfigurasi NextAuth
  prisma.ts             # Prisma singleton
  redis.ts              # Redis client
  roomStore.ts          # State room kuis (Redis, TTL 2 jam)
  rateLimit.ts          # Rate limiter sliding window
  notifications.ts      # Buat & broadcast notifikasi
  activity.ts           # Catat ActivityFeed
  shareImage.ts         # Generate Cloudinary OG image URL
  cloudinary.ts         # Cloudinary client
  schemas.ts            # Zod validation schemas
components/             # React components
tests/                  # 12 file, 92 tests
prisma/                 # Schema + migrations
```

## Perintah Berguna

```bash
npm install                              # Install dependencies & setup husky
npm run dev                              # Dev server (port 3000)
npm test                                 # Jalankan semua test
npx prisma studio                        # GUI database
npx prisma migrate dev --name <nama>     # Buat migration baru
```

## Standar Pengembangan

Proyek ini menerapkan beberapa best practices untuk menjaga kualitas kode:

1.  **Conventional Commits:** Gunakan format `tipe: deskripsi` (contoh: `feat: tambah kuis`, `fix: perbaiki bug`).
2.  **Linting & Formatting:** Dijalankan otomatis saat commit via `husky` dan `lint-staged`.
3.  **Automated Testing:** CI akan menjalankan lint, type-check, security audit, dan tests pada setiap push/PR.
4.  **AI-Ready:** Gunakan dokumen `GEMINI.md` sebagai panduan bagi agen AI.

## Status Project

- TypeScript: 0 error
- Tests: 92 passed (12 file)
- Build production: berhasil
