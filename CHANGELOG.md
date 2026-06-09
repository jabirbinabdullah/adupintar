# Changelog — Adu Pintar

Semua perubahan signifikan pada proyek ini dicatat di sini.
Format mengikuti [Keep a Changelog](https://keepachangelog.com/id/1.0.0/).

---

## [Unreleased]

---

## [1.1.0] — 2026-06-09

### Ditambahkan
- **Timer adaptif per tingkat kesulitan** — soal EASY/MEDIUM/HARD punya batas waktu berbeda; dapat dikonfigurasi per stage kuis.
- **Halaman paket soal** — admin dapat melihat, membuat, dan mengelola paket soal dari halaman `/admin/quizzes`.
- **Migrasi auth ke Pages Router** — setelah konflik Socket.io dengan App Router, `[...nextauth].ts` dipindahkan kembali ke `pages/api/auth/`.

---

## [1.0.0] — 2026-06-03

### Ditambahkan
- **Multi-stage quiz** — satu sesi kuis dapat terdiri dari beberapa stage dengan pool soal, timer, dan poin berbeda per stage.
- **Import soal massal dari XLSX** — admin dapat mengunggah file Excel berisi soal (kolom: `content`, `type`, `difficulty`, `points`, `category`, `option_a`–`option_d`, `correct_answer`, `explanation`, `tags`). Laporan per-baris dikembalikan (ok/error).
- **Template XLSX** — endpoint `GET /api/admin/questions/template` mengunduh template siap pakai.
- **Bank soal & kategori** — model `Question`, `Category`, `QuizStage`, `StageQuestion` di Prisma; CRUD lengkap lewat API admin.
- **Upload gambar soal** — soal dapat dilampirkan gambar via Cloudinary (`/api/admin/questions/[id]/image`).
- **Undangan peserta via email** — admin/peserta terdaftar dapat mengundang via email; token berlaku 7 hari; penerimaan via `/api/invite/[token]/accept`.
- **OAuth Google** — login dengan akun Google via NextAuth Credentials + Google Provider.

### Diubah
- Auth dipindahkan ke NextAuth.js (sebelumnya JWT manual di cookie).
- Database migrasi dari SQLite ke PostgreSQL (Neon).
- Semua API routes menggunakan validasi Zod.
- Styling dimigrasi dari inline CSS ke Tailwind CSS.
- Redis (Upstash) digunakan untuk state Socket.io room.

### Infrastruktur
- Deploy ke Vercel + Neon + Upstash.
- Rate limiting di endpoint register, login, dan upload.
- Error monitoring dengan Sentry.
- Test suite dengan Vitest + Testing Library (unit & API integration).

---

## [0.1.0] — 2026-05-28

Rilis awal hasil `e56625e` — sistem kompetisi dasar, autentikasi manual JWT, kuis real-time Socket.io, SQLite.

### Fitur awal
- Register & login dengan JWT cookie manual.
- Buat dan daftar kompetisi (individu & tim).
- Sesi kuis multiplayer real-time via Socket.io.
- Leaderboard skor akhir kuis.
- Halaman admin dasar.
