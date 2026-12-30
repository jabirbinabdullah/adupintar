# Adu Pintar

Platform kuis multiplayer real-time dan manajemen kompetisi tim/individu. Dibangun sebagai project latihan Next.js fullstack.

## Tech Stack

| Kategori    | Teknologi                                       |
| ----------- | ----------------------------------------------- |
| Framework   | Next.js 16 (App Router + Pages Router)          |
| Database    | PostgreSQL via Prisma ORM                       |
| Auth        | NextAuth.js 4.x — JWT + Google/Facebook OAuth   |
| Real-time   | Socket.io 4.x                                   |
| Styling     | Tailwind CSS 4.x                                |
| Storage     | Cloudinary (avatar, poster kompetisi, OG image) |
| Cache/State | Redis (Socket.io room state, rate limiting)     |
| Testing     | Vitest 4.x + @testing-library/react             |

## Cara Menjalankan

### Prasyarat

- Node.js 22.12+
- PostgreSQL (lokal atau cloud)
- Redis di Upstash (aplikasi memakai REST API-nya)
- Akun Cloudinary
- Akun Google & Facebook (untuk OAuth, opsional)
- Docker Desktop (untuk pemindaian rahasia di hook commit dan gate lokal)

### Setup

```bash
# Install dependencies
npm install

# Salin env vars dan isi nilainya
cp .env.example .env

# Buat Prisma Client (wajib; migrate dev tidak membuatnya)
npx prisma generate

# Jalankan migrasi database
npx prisma migrate dev

# Jalankan dev server (port 3000)
npm run dev
```

Buka `http://localhost:3000`.

### Data Seed (opsional, untuk testing lokal)

Untuk mengisi database dengan data dummy (user, tim, kategori, soal, paket kuis, kompetisi lengkap dengan match/standing/chat, dst.) demi simulasi dan pengujian fitur:

```bash
npx prisma db seed
```

Skrip ini **menghapus** data lama di tabel yang di-seed lalu membuat ulang dari nol — jangan dijalankan ke database production. Skala data: ±120 user, 27 tim, 240 soal, 15 paket kuis, 36 kompetisi.

Semua user hasil seed memakai password yang sama: **`Password123!`**. Salah satu akun admin tetap tersedia dengan email **`admin@test.com`**.

Detail lengkap generator data ada di `prisma/seed.ts`.

### Variabel Lingkungan Wajib

```env
DATABASE_URL=postgresql://...
NEXTAUTH_SECRET=...
NEXTAUTH_URL=http://localhost:3000
UPSTASH_REDIS_REST_URL=https://...
UPSTASH_REDIS_REST_TOKEN=...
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
- Format: gugur tunggal, gugur ganda (double elimination), round robin, hybrid, dan Swiss
- Pendaftaran, undangan, jadwal match, dan klasemen
- Chat real-time per kompetisi
- Share hasil dengan OG image (Twitter/X + copy link)
- Upload poster kompetisi (rasio 16:9, via Cloudinary)

### Tim Penyelenggara & Langganan

- Ketua tim membuat dan mengelola kompetisinya sendiri di `/team`
- Tier gratis: 3 kompetisi per bulan kalender (WIB); tim berlangganan tanpa batas
- Tim berlangganan mendapat branding dan satu sponsor per kompetisi, serta export lanjutan
- Belum ada payment gateway: pembayaran diterima di luar aplikasi, lalu admin mengaktifkan paket di `/admin/subscriptions`

### Kuis Real-time (Live)

- Room kuis via Socket.io — pemain join, jawab soal, skor tersimpan otomatis
- Timer countdown client-side
- Resolusi otomatis match kuis saat kuis selesai
- Mode spectator — penonton bergabung tanpa ikut bermain (`/quiz/[quizId]/spectate`)
- Fair-play untuk kompetisi tipe Kuis: pindah tab/jendela dan percobaan copy-paste selama match live terdeteksi

### Kuis Asinkron — Solo & Duel

- Mode solo/self-paced: mulai kapan saja, tanpa room Socket.io
- Duel 1v1 asinkron: giliran bergantian, didorong via push notification
- Terintegrasi penuh ke sistem XP/streak (skor & progres konsisten lintas mode)

### Gamifikasi & Retensi

- XP per jawaban benar & bonus kuis selesai, streak harian (zona waktu WIB) dengan reminder push
- Liga mingguan otomatis berdasarkan band XP, dengan "streak wager" opsional
- Achievement rule-based, ditampilkan terkunci sampai di-unlock

### AI & Personalisasi (opt-in, satu toggle di profil)

- Generate soal otomatis untuk admin (DeepSeek API)
- Hint otomatis setelah jawaban salah (bukan langsung kunci jawaban)
- Rekomendasi latihan personal & ringkasan performa mingguan AI-generated

### Sekolah — Lomba & Asesmen

- Hierarki Sekolah → Kelas, pembuatan tim otomatis dari roster kelas
- Ujian/asesmen async (pretest, posttest, ujian harian/akhir semester) dengan timer server-enforced, anti-cheat (deteksi tab-switch/blur, blokir copy-paste), dan autosave
- Sesi ujian live yang dipandu guru
- Penilaian manual untuk soal Isian Singkat
- Ekspor rekap nilai ke Excel dan PDF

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
- Manajemen kompetisi, sekolah & kelas, ujian, soal, paket kuis, dan kategori
- Manajemen langganan tim (`/admin/subscriptions`)

### Notifikasi & PWA

- Notifikasi real-time via Socket.io (match dimulai, hasil kuis, dll.) + push notification (Web Push/VAPID) saat user offline
- Progressive Web App: manifest, ikon, service worker cache-first, halaman offline

## Struktur Direktori

```
app/                    # App Router — halaman UI
  page.tsx              # Homepage (hero, kompetisi, kuis, statistik)
  admin/                # Dashboard admin (kompetisi, soal, kuis, user, kategori)
  assessments/          # UI ujian/asesmen Sekolah
  team/                 # Area ketua tim: kompetisi sendiri, kuota, branding
  invite/[token]/       # Terima undangan
  competitions/[id]/    # Detail kompetisi + chat + live match + share + scoreboard
  duel/                 # Duel kuis asinkron 1v1
  solo/                 # Kuis solo/self-paced
  feed/                 # Feed aktivitas
  leaderboard/          # Leaderboard global + liga mingguan
  login/ register/      # Auth + OAuth
  profile/              # Profil user (XP, streak, achievement, toggle AI insight)
  quiz/[quizId]/         # Sesi kuis real-time (live) + spectate
pages/api/              # Pages Router — hanya API routes
  socket.ts             # Socket.io handler (wajib Pages Router)
  auth/                 # NextAuth handler
  competitions/         # CRUD + aksi kompetisi
  admin/                # Endpoint admin
  assessments/           # Endpoint ujian/asesmen Sekolah
  quizzes/                # Endpoint kuis solo & duel (attempts, answer)
  duels/                  # Endpoint duel 1v1
  gamification/           # Endpoint liga mingguan, achievement, streak wager
  cron/                   # Endpoint terjadwal (Vercel Cron atau systemd): reminder streak, finalisasi liga, ringkasan AI mingguan
  users/[userId]/         # Follow/unfollow, toggle AI insight
  feed.ts                 # Feed API
lib/                    # Utilities & helpers
  auth.ts               # Konfigurasi NextAuth
  prisma.ts             # Prisma singleton
  redis.ts              # Redis client
  roomStore.ts          # State room kuis (Redis, TTL 2 jam)
  rateLimit.ts          # Rate limiter sliding window
  notifications.ts      # Buat & broadcast notifikasi (Socket.io + push)
  webPush.ts             # Web Push (VAPID)
  activity.ts           # Catat ActivityFeed
  shareImage.ts         # Generate Cloudinary OG image URL
  cloudinary.ts         # Cloudinary client
  schemas.ts            # Zod validation schemas
  quizEngine.ts          # Soal/shuffle/grading — dipakai live & solo/duel
  quizCompletion.ts      # Alur "kuis selesai" (QuizResult, XP, streak) lintas mode
  league.ts / streak.ts  # Liga mingguan, streak harian (WIB) & streak wager
  ai.ts                  # Client DeepSeek (generate soal, hint, ringkasan mingguan)
  recommendations.ts     # Rekomendasi latihan personal (rule-based)
components/             # React components (termasuk components/skeletons untuk loading.tsx)
tests/                  # Tes API, unit, dan komponen (Vitest)
prisma/                 # Schema + migrations
deploy/linux/           # Skrip dan konfigurasi deploy ke server Linux
```

## Perintah Berguna

```bash
npm install                              # Install dependencies & setup husky
npm run dev                              # Dev server (port 3000)
npm test                                 # Jalankan semua test
npx prisma generate                      # Buat ulang Prisma Client setelah schema berubah
npx prisma studio                        # GUI database
npx prisma migrate dev --name <nama>     # Buat migration baru
npx prisma db seed                       # Isi database dengan data dummy (testing lokal)
```

## Deploy

- **Vercel:** build menjalankan `npm run vercel-build`; migrasi database otomatis hanya untuk build production. Lihat `docs/rilis-dan-rollback.md`.
- **Server Linux:** PostgreSQL lokal, Redis tetap Upstash. Lihat `docs/deploy-linux.md`.

## Standar Pengembangan

Proyek ini menerapkan beberapa best practices untuk menjaga kualitas kode:

1.  **Conventional Commits:** Gunakan format `tipe: deskripsi` (contoh: `feat: tambah kuis`, `fix: perbaiki bug`).
2.  **Linting & Formatting:** Dijalankan otomatis saat commit via `husky` dan `lint-staged`.
3.  **Automated Testing:** Sebelum PR, jalankan gate lokal `scripts/ci-local.ps1` (install, Prettier, lint, type-check, security audit, tests, dan pemindaian rahasia dengan gitleaks). Workflow GitHub Actions berjalan otomatis pada setiap pull request ke `master`, dan bisa juga dijalankan manual.
4.  **AI-Ready:** Gunakan dokumen `GEMINI.md` sebagai panduan bagi agen AI.

## Status Project

- TypeScript: 0 error
- Tests: 717 passed (71 file), per 29 Desember 2026
- Versi: 1.3.0 (lihat `CHANGELOG.md`; cara merilis dan kembali ke versi lama ada di `docs/rilis-dan-rollback.md`)
