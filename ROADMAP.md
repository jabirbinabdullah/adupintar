# Roadmap Pengembangan Adu Pintar

Roadmap ini dibagi dalam tiga fase yang diadopsi secara bertahap, berdasarkan review project yang dilakukan pada 31 Mei 2026.

---

## Fase 1 — Perkuat Fondasi (Opsi A)

**Tujuan:** Membuat codebase yang lebih robust, aman, dan maintainable sebelum menambah fitur baru.

### 1.1 Validasi Input dengan Zod
- [ ] Install dan konfigurasi `zod`
- [ ] Tambahkan schema validasi di semua API routes:
  - `POST /api/auth/register` — validasi email, panjang password, nama
  - `POST /api/auth/login` — validasi format email
  - `POST /api/teams/create` — validasi nama tim
  - `POST /api/competitions/create` — validasi nama, type, format
  - `POST /api/competitions/[id]/register` — validasi userId/teamId
- [ ] Kembalikan error message yang informatif ke client

### 1.2 Migrasi Database ke PostgreSQL
- [ ] Setup PostgreSQL lokal (atau pakai Supabase/Neon untuk cloud)
- [ ] Update `DATABASE_URL` di `.env`
- [ ] Update `datasource` di `prisma/schema.prisma` dari `sqlite` ke `postgresql`
- [ ] Jalankan ulang `prisma migrate dev`
- [ ] Uji semua fitur setelah migrasi

### 1.3 Tambahkan Tailwind CSS
- [ ] Install `tailwindcss`, `postcss`, `autoprefixer`
- [ ] Inisialisasi konfigurasi Tailwind
- [ ] Refactor styling inline di semua halaman ke Tailwind classes
- [ ] Buat desain yang konsisten: warna, spacing, tipografi
- [ ] Prioritas halaman: login, register, competitions/index, quiz/[quizId]

### 1.4 Unit & Integration Testing
- [ ] Setup **Vitest** + **@testing-library/react**
- [ ] Tulis unit test untuk komponen:
  - `QuizCard.tsx`
  - `Leaderboard.tsx`
- [ ] Tulis integration test untuk API routes kritis:
  - Auth register & login
  - Competition create & start
- [ ] Amankan endpoint `/api/dev/make-admin` — batasi hanya di environment development

---

## Fase 2 — Upgrade Arsitektur (Opsi B)

**Tujuan:** Modernisasi arsitektur agar lebih scalable dan menggunakan best practice terkini.

### 2.1 Migrasi ke Next.js App Router
- [ ] Upgrade Next.js ke versi 14+
- [ ] Pelajari App Router: `app/` directory, Server Components, `layout.tsx`
- [ ] Migrasi halaman satu per satu (mulai dari yang paling sederhana):
  - `index.tsx` → `app/page.tsx`
  - `login.tsx` → `app/login/page.tsx`
  - `register.tsx` → `app/register/page.tsx`
  - `profile.tsx` → `app/profile/page.tsx`
  - `competitions/` → `app/competitions/`
  - `quiz/` → `app/quiz/`
  - `admin/` → `app/admin/`
- [ ] Migrasi API routes ke Route Handlers (`app/api/`)
- [ ] Manfaatkan Server Actions untuk form submission

### 2.2 Redis untuk Socket.io State
- [ ] Setup Redis (lokal atau Upstash untuk cloud)
- [ ] Install `ioredis` atau `@upstash/redis`
- [ ] Pindahkan in-memory room state di `socket.ts` ke Redis:
  - Room data (players, scores, current question)
  - Room lifecycle (create, join, destroy)
- [ ] Pastikan socket handler membaca/menulis dari Redis
- [ ] Test skenario server restart — state harus tetap ada

### 2.3 Ganti Auth dengan NextAuth.js
- [ ] Install `next-auth`
- [ ] Setup Credentials Provider (email + password, untuk mempertahankan flow saat ini)
- [ ] Opsional: tambahkan OAuth provider (Google, GitHub)
- [ ] Migrasi session dari JWT cookie manual ke NextAuth session
- [ ] Update semua `getServerSideProps` yang melakukan verifikasi token manual

---

## Fase 3 — Fitur Baru (Opsi C)

**Tujuan:** Menambah value aplikasi dengan fitur yang relevan untuk pengguna.

### 3.1 Hasil Match Real-time
- [ ] Tambahkan UI input skor di halaman `competitions/[id].tsx`
- [ ] Buat API route `PUT /api/competitions/[id]/matches/[matchId]` untuk update skor
- [ ] Broadcast update skor ke semua user yang melihat halaman lewat Socket.io
- [ ] Update status match otomatis (PENDING → IN_PROGRESS → FINISHED)
- [ ] Regenerasi bracket untuk babak berikutnya (single elimination)

### 3.2 Sistem Notifikasi
- [ ] Buat model `Notification` di Prisma schema
- [ ] Trigger notifikasi pada event:
  - Kompetisi yang diikuti dimulai
  - Match dijadwalkan / lawan sudah ditentukan
  - Match selesai dan ada pemenang
- [ ] Tampilkan notifikasi di navbar (badge jumlah unread)
- [ ] Kirim notifikasi real-time via Socket.io ke user yang sedang online

### 3.3 History & Statistik
- [ ] Halaman `profile.tsx` diperluas: tampilkan riwayat kompetisi yang diikuti
- [ ] Statistik per user: total kompetisi, win rate, quiz score rata-rata
- [ ] Halaman statistik tim: performa tim di tiap kompetisi
- [ ] Leaderboard global: ranking user berdasarkan total poin/menang

### 3.4 Upload Gambar (Avatar)
- [ ] Setup file storage: **Cloudinary** atau **Uploadthing**
- [ ] Tambahkan field `avatarUrl` di model `User` dan `Team`
- [ ] Tambahkan komponen upload di halaman profil
- [ ] Tampilkan avatar di leaderboard, bracket, dan profil

---

## Fase 4 — Gameplay & Polish

**Tujuan:** Memperdalam fitur inti dan mempersiapkan app untuk production.

### 4.1 Persistensi Skor Kuis
- [ ] Tambahkan model `QuizResult` di Prisma schema (userId, quizId, score, playedAt)
- [ ] Simpan skor ke database saat kuis selesai (dari socket handler `quiz-finished`)
- [ ] Tampilkan riwayat dan rata-rata skor kuis di halaman profil

### 4.2 Turnamen Kuis (Gabungan Kuis + Kompetisi)
- [ ] Tambahkan tipe kompetisi `QUIZ` — setiap match adalah sesi kuis multiplayer
- [ ] Integrasikan hasil kuis sebagai penentu pemenang match otomatis
- [ ] Timer per pertanyaan (countdown di UI kuis)

### 4.3 Production-Ready
- [ ] Deploy ke Vercel + Neon (PostgreSQL cloud) + Upstash (Redis cloud)
- [ ] Rate limiting di API endpoints kritis (register, login, upload)
- [ ] Error monitoring dengan Sentry
- [ ] Test coverage untuk fitur Fase 3 (match update, notifikasi, leaderboard)

---

## Fase 5 — Fitur Sosial

**Tujuan:** Meningkatkan engagement antar pengguna.

### 5.1 Sistem Pertemanan / Follow
- [ ] Model `Follow` (followerId, followingId)
- [ ] Tombol follow di profil user / halaman leaderboard
- [ ] Feed aktivitas: kompetisi yang diikuti teman

### 5.2 Chat Kompetisi
- [ ] Chat room per kompetisi via Socket.io
- [ ] Tampilkan chat di halaman `competitions/[id]`
- [ ] Moderasi: admin bisa hapus pesan

### 5.3 Share Hasil
- [ ] Generate gambar hasil kompetisi (OG image) via Cloudinary
- [ ] Tombol share ke Twitter/X dan copy link

---

## Fase 6 — Admin Dashboard

**Tujuan:** Kontrol dan visibilitas platform untuk admin.

### 6.1 Statistik Platform
- [ ] Halaman `/admin` dengan metrik: total user, kompetisi aktif, match per hari
- [ ] Grafik sederhana (chart.js atau recharts)

### 6.2 Manajemen User
- [ ] Tabel user di admin dengan filter role
- [ ] Aksi: ban user (tambah field `banned` di User), reset password

---

## Urutan Prioritas

```
Fase 1 (Fondasi)  →  Fase 2 (Arsitektur)  →  Fase 3 (Fitur)  →  Fase 4 (Polish)  →  Fase 5 & 6
   ~3-4 minggu          ~4-6 minggu             ~4-6 minggu         ~3-4 minggu        bebas
```

Selesaikan Fase 1 sepenuhnya sebelum masuk Fase 2. Fase 3 bisa dikerjakan item per item tanpa urutan ketat.
Fase 4–6 bisa dikerjakan per item sesuai prioritas.

---

## Status

| Fase | Item | Status |
|------|------|--------|
| 1 | Validasi Input (Zod) | ✅ Selesai (31 Mei 2026) |
| 1 | Migrasi ke PostgreSQL | ✅ Selesai (31 Mei 2026) |
| 1 | Tailwind CSS | ✅ Selesai (31 Mei 2026) |
| 1 | Testing (Vitest) | ✅ Selesai (31 Mei 2026) |
| 1 | Amankan /api/dev/make-admin | ✅ Selesai (31 Mei 2026) |
| 2 | Migrasi App Router | ✅ Selesai (1 Jun 2026) |
| 2 | Redis untuk Socket state | ✅ Selesai (1 Jun 2026) |
| 2 | NextAuth.js | ✅ Selesai (1 Jun 2026) |
| 3 | Match real-time | ✅ Selesai (2 Jun 2026) |
| 3 | Sistem notifikasi | ✅ Selesai (2 Jun 2026) |
| 3 | History & statistik | ✅ Selesai (2 Jun 2026) |
| 3 | Upload avatar | ✅ Selesai (2 Jun 2026) |
| 4 | Persistensi skor kuis | ✅ Selesai (2 Jun 2026) |
| 4 | Turnamen kuis | ✅ Selesai (2 Jun 2026) |
| 4 | Production-ready (deploy, rate limit, Sentry, test) | ✅ Selesai (2 Jun 2026) |
| 5 | Sistem pertemanan / follow | ✅ Selesai (2 Jun 2026) |
| 5 | Chat kompetisi | ✅ Selesai (2 Jun 2026) |
| 5 | Share hasil | ✅ Selesai (2 Jun 2026) |
| 6 | Statistik platform (admin dashboard) | ✅ Selesai (2 Jun 2026) |
| 6 | Manajemen user | ✅ Selesai (2 Jun 2026) |
