# Roadmap Pengembangan Adu Pintar

Roadmap ini dibagi dalam tiga fase yang diadopsi secara bertahap, berdasarkan review project yang dilakukan pada 31 Mei 2026.

---

## Fase 1 — Perkuat Fondasi (Opsi A)

**Tujuan:** Membuat codebase yang lebih robust, aman, dan maintainable sebelum menambah fitur baru.

### 1.1 Validasi Input dengan Zod

- [x] Install dan konfigurasi `zod`
- [x] Tambahkan schema validasi di semua API routes:
  - `POST /api/auth/register` — validasi email, panjang password, nama
  - `POST /api/auth/login` — validasi format email
  - `POST /api/teams/create` — validasi nama tim
  - `POST /api/competitions/create` — validasi nama, type, format
  - `POST /api/competitions/[id]/register` — validasi userId/teamId
- [x] Kembalikan error message yang informatif ke client

### 1.2 Migrasi Database ke PostgreSQL

- [x] Setup PostgreSQL lokal (atau pakai Supabase/Neon untuk cloud)
- [x] Update `DATABASE_URL` di `.env`
- [x] Update `datasource` di `prisma/schema.prisma` dari `sqlite` ke `postgresql`
- [x] Jalankan ulang `prisma migrate dev`
- [x] Uji semua fitur setelah migrasi

### 1.3 Tambahkan Tailwind CSS

- [x] Install `tailwindcss`, `postcss`, `autoprefixer`
- [x] Inisialisasi konfigurasi Tailwind
- [x] Refactor styling inline di semua halaman ke Tailwind classes
- [x] Buat desain yang konsisten: warna, spacing, tipografi
- [x] Prioritas halaman: login, register, competitions/index, quiz/[quizId]

### 1.4 Unit & Integration Testing

- [x] Setup **Vitest** + **@testing-library/react**
- [x] Tulis unit test untuk komponen:
  - `QuizCard.tsx`
  - `Leaderboard.tsx`
- [x] Tulis integration test untuk API routes kritis:
  - Auth register & login
  - Competition create & start
- [x] Amankan endpoint `/api/dev/make-admin` — batasi hanya di environment development

---

## Fase 2 — Upgrade Arsitektur (Opsi B)

**Tujuan:** Modernisasi arsitektur agar lebih scalable dan menggunakan best practice terkini.

### 2.1 Migrasi ke Next.js App Router

- [x] Upgrade Next.js ke versi 14+
- [x] Pelajari App Router: `app/` directory, Server Components, `layout.tsx`
- [x] Migrasi halaman satu per satu (mulai dari yang paling sederhana)
- [x] Migrasi API routes ke Route Handlers (`app/api/`)
- [x] Manfaatkan Server Actions untuk form submission

> **Catatan (Jun 2026):** Setelah implementasi awal, auth dimigrasi kembali ke Pages Router
> karena konflik Socket.io dengan App Router. Keputusan ini disengaja — lihat [Keputusan Router](#keputusan-router) di bawah.
>
> **Catatan (13 Agu 2026):** Rollback Jun 2026 di atas sudah tidak berlaku. UI sudah dimigrasi
> ulang sepenuhnya ke App Router asli, hanya Socket.io yang tetap di Pages API. Lihat status
> terbaru di [Keputusan Router](#keputusan-router) di bawah.

### 2.2 Redis untuk Socket.io State

- [x] Setup Redis (Upstash cloud)
- [x] Install `@upstash/redis`
- [x] Pindahkan in-memory room state di `socket.ts` ke Redis:
  - Room data (players, scores, current question)
  - Room lifecycle (create, join, destroy)
- [x] Pastikan socket handler membaca/menulis dari Redis
- [x] Test skenario server restart — state harus tetap ada

### 2.3 Ganti Auth dengan NextAuth.js

- [x] Install `next-auth`
- [x] Setup Credentials Provider (email + password, untuk mempertahankan flow saat ini)
- [x] Tambahkan OAuth provider (Google)
- [x] Tambahkan OAuth provider (Facebook)
- [x] Migrasi session dari JWT cookie manual ke NextAuth session
- [x] Update semua `getServerSideProps` yang melakukan verifikasi token manual

---

## Fase 3 — Fitur Baru (Opsi C)

**Tujuan:** Menambah value aplikasi dengan fitur yang relevan untuk pengguna.

### 3.1 Hasil Match Real-time

- [x] Tambahkan UI input skor di halaman `competitions/[id].tsx`
- [x] Buat API route `PUT /api/competitions/[id]/matches/[matchId]` untuk update skor
- [x] Broadcast update skor ke semua user yang melihat halaman lewat Socket.io
- [x] Update status match otomatis (PENDING → IN_PROGRESS → FINISHED)
- [x] Regenerasi bracket untuk babak berikutnya (single elimination)

### 3.2 Sistem Notifikasi

- [x] Buat model `Notification` di Prisma schema
- [x] Trigger notifikasi pada event:
  - Kompetisi yang diikuti dimulai
  - Match dijadwalkan / lawan sudah ditentukan
  - Match selesai dan ada pemenang
- [x] Tampilkan notifikasi di navbar (badge jumlah unread)
- [x] Kirim notifikasi real-time via Socket.io ke user yang sedang online

### 3.3 History & Statistik

- [x] Halaman `profile.tsx` diperluas: tampilkan riwayat kompetisi yang diikuti
- [x] Statistik per user: total kompetisi, win rate, quiz score rata-rata
- [x] Halaman statistik tim: performa tim di tiap kompetisi
- [x] Leaderboard global: ranking user berdasarkan total poin/menang

### 3.4 Upload Gambar (Avatar)

- [x] Setup file storage: Cloudinary
- [x] Tambahkan field `avatarUrl` di model `User` dan `Team`
- [x] Tambahkan komponen upload di halaman profil
- [x] Tampilkan avatar di leaderboard, bracket, dan profil

---

## Fase 4 — Gameplay & Polish

**Tujuan:** Memperdalam fitur inti dan mempersiapkan app untuk production.

### 4.1 Persistensi Skor Kuis

- [x] Tambahkan model `QuizResult` di Prisma schema (userId, quizId, score, playedAt)
- [x] Simpan skor ke database saat kuis selesai (dari socket handler `quiz-finished`)
- [x] Tampilkan riwayat dan rata-rata skor kuis di halaman profil

### 4.2 Turnamen Kuis (Gabungan Kuis + Kompetisi)

- [x] Tambahkan tipe kompetisi `QUIZ` — setiap match adalah sesi kuis multiplayer
- [x] Integrasikan hasil kuis sebagai penentu pemenang match otomatis
- [x] Timer per pertanyaan (countdown di UI kuis)

### 4.3 Production-Ready

- [x] Deploy ke Vercel + Neon (PostgreSQL cloud) + Upstash (Redis cloud)
- [x] Rate limiting di API endpoints kritis (register, login, upload)
- [x] Error monitoring dengan Sentry
- [x] Test coverage untuk fitur Fase 3 (match update, notifikasi, leaderboard)

---

## Fase 5 — Fitur Sosial

**Tujuan:** Meningkatkan engagement antar pengguna.

### 5.1 Sistem Pertemanan / Follow

- [x] Model `Follow` (followerId, followingId)
- [x] Tombol follow di profil user / halaman leaderboard
- [x] Feed aktivitas: kompetisi yang diikuti teman

### 5.2 Chat Kompetisi

- [x] Chat room per kompetisi via Socket.io
- [x] Tampilkan chat di halaman `competitions/[id]`
- [x] Moderasi: admin bisa hapus pesan

### 5.3 Share Hasil

- [x] Generate gambar hasil kompetisi (OG image) via Cloudinary
- [x] Tombol share ke Twitter/X dan copy link

---

## Fase 6 — Admin Dashboard

**Tujuan:** Kontrol dan visibilitas platform untuk admin.

### 6.1 Statistik Platform

- [x] Halaman `/admin` dengan metrik: total user, kompetisi aktif, match per hari
- [x] Grafik sederhana (recharts)

### 6.2 Manajemen User

- [x] Tabel user di admin dengan filter role
- [x] Aksi: ban user (tambah field `banned` di User), reset password

---

## Fase 7 — Engagement & Retensi

**Tujuan:** Menjaga user tetap terhubung ke platform di luar sesi browser, dan mengevaluasi jalur monetisasi.

### 7.1 Notifikasi Push

- [x] Web Push API berbasis VAPID (`lib/webPush.ts`)
- [x] Model `PushSubscription` + endpoint subscribe/unsubscribe
- [x] Toggle aktif/nonaktif di UI (`components/PushNotificationToggle.tsx`) — **catatan 11 Okt 2026:** komponennya dibuat tapi tidak pernah di-render di mana pun sampai ditemukan saat kerja 8.6; sekarang tersambung permanen di `app/profile/page.tsx` (bagian "Notifikasi"), terpisah dari kemunculan kontekstualnya di `EngagementPrompt.tsx`
- [x] Integrasi ke `createNotifications` — kirim Socket.io + push secara paralel

### 7.2 Mobile PWA

- [x] Manifest + ikon
- [x] Service worker: cache-first aset, skip API/socket, fallback offline
- [x] Halaman `/offline`

### 7.3 Monetisasi

- [ ] Model entry fee kompetisi via Midtrans — **di-skip untuk saat ini** (2026-07-29), belum ada tanggal pengerjaan berikutnya

### Fitur tambahan Fase 7 (di luar rencana awal)

Dikerjakan sekaligus dengan item 7.1–7.2, belum direncanakan sebelumnya:

- [x] Mode spectator kuis real-time (`/quiz/[quizId]/spectate`)
- [x] Generate soal otomatis dengan AI (DeepSeek API) di halaman admin soal
- [x] Halaman detail kompetisi admin (peserta, match, klasemen), jadwal match, dan koreksi hasil match
- [x] Broadcast pengumuman kompetisi + export XLSX + live scoreboard
- [x] Statistik performa soal (log jawaban, accuracy rate, tren bulanan)
- [x] Perbaikan keamanan: ban check aktif per refresh session, CSPRNG untuk reset password, validasi JWT pada handshake Socket.io
- [x] Dev tooling: Husky, commitlint, CI, Dependabot, coverage threshold

> **Catatan (1 Agu 2026):** Item 7.3 (monetisasi entry fee via Midtrans) direvisi menjadi bagian dari
> strategi freemium hybrid yang lebih luas — lihat [Fase 8.4](#84-monetisasi-freemium-hybrid-revisi-73).

---

## Fase 8 — Gamifikasi, Personalisasi AI & Komunitas

**Tujuan:** Naikkan retensi dan engagement dengan mekanik yang terbukti efektif di platform sejenis, memperdalam fitur AI yang sudah ada jadi personalisasi, dan membuka jalur pertumbuhan lewat konten komunitas — tanpa mengulang kesalahan monetisasi single-channel yang menjatuhkan kompetitor sejenis.

Roadmap ini disusun berdasarkan kajian kompetitor (31 Jul – 1 Agu 2026): Kahoot, Quizizz, Blooket, Gimkit, Duolingo, Challonge/Toornament, Sporcle, serta studi kegagalan QuizUp dan HQ Trivia. Ringkasan kajian ada di subsection [Dasar Riset](#dasar-riset-fase-8) di bawah.

### 8.1 Sistem Gamifikasi & Retensi (XP, Streak, Liga Mingguan)

Terinspirasi dari mekanik Duolingo — streak (loss-aversion) terbukti menaikkan retensi hari-30 hingga 2.4x pada user dengan streak 7+ hari, dan liga mingguan dengan matchmaking berbasis aktivitas (bukan skill absolut) menaikkan penyelesaian sesi ~25%.

> **Catatan (1 Agu 2026):** Item ini dipecah jadi dua slice pengerjaan — liga mingguan berbasis band XP
> baru masuk akal setelah ada data XP nyata untuk di-cohort. Lihat detail perbedaan dari draft awal di
> [Slice 1](#slice-1--xp--streak-selesai) di bawah.

**Slice 1 — XP & Streak (✅ selesai, 1 Agu 2026)**

- [x] Model Prisma baru: `UserXp` (userId, totalXp), `XpLog` (source, amount, createdAt), `Streak` (userId, currentStreak, longestStreak, lastActiveDate)
- [x] XP diberikan saat jawaban benar (`question.points`) dan saat kuis selesai (bonus tetap) — hook di `pages/api/socket.ts`
- [x] Streak harian dicatat berbasis tanggal WIB (`lib/streak.ts`, bukan UTC mentah — menghindari salah hitung untuk user yang main larut malam)
- [x] Reminder streak via push sebelum streak hilang (`pages/api/cron/streak-reminder.ts`, dipicu Vercel Cron, reuse `lib/webPush.ts`/`lib/notifications.ts`)
- [x] Komponen UI: `XpBar`, `StreakIndicator` — integrasi ke `app/profile/`
- [x] Feedback XP realtime di banner jawaban kuis (`app/quiz/[quizId]/page.tsx`), bukan lewat API route terpisah
- Deviasi sengaja dari draft awal: **tidak** ada `pages/api/gamification/xp.ts`/`streaks.ts` (belum ada kebutuhan client-side fetch terpisah — profil sudah query Prisma langsung sebagai Server Component); **tidak** reuse `LeagueStanding` untuk data XP (model itu terikat wajib ke Competition/Registration)

**Slice 2 — Liga Mingguan & Achievement (✅ selesai, 14 Agu 2026)**

- [x] Model Prisma baru: `Achievement` + `UserAchievement`, dan model liga mingguan baru (`WeeklyLeague` + `WeeklyLeagueEntry`, tier `LeagueTier` — bukan reuse `LeagueStanding`, lihat catatan di slice 1)
- [x] Liga mingguan: cohort otomatis berdasarkan band XP dari data `UserXp` yang sudah berjalan — tier dikunci ke entri pertama user di minggu berjalan (`lib/league.ts`) supaya tidak berpindah liga di tengah minggu hanya karena naik-turun sedikit XP
- [x] Komponen UI: `LeagueTable`, `AchievementGrid` — integrasi ke `app/profile/` dan `app/leaderboard/`
- [x] API routes liga/achievement (`pages/api/gamification/leagues.ts`, `.../achievements.ts`)
- [x] Broadcast hasil liga mingguan via Socket.io — cron mingguan (`pages/api/cron/league-finalize.ts`, dipicu Vercel Cron) reuse `createNotifications` (notifikasi + push + Socket.io sekaligus)
- [x] Opsi "streak wager" — `pages/api/gamification/streak-wager.ts`, resolusi menang/kalah di `lib/streak.ts` (`recordDailyActivity`), reuse model `Streak` yang sudah ada (field `wagerXp`/`wagerDate` baru)

**Status:** ✅ Selesai (14 Agu 2026).

- Achievement rule-based (bukan CRUD admin) — katalog statis di `lib/achievements.ts`, di-upsert lazy ke DB (`ensureAchievementCatalog`) supaya achievement yang belum pernah di-unlock siapa pun tetap tampil terkunci di grid, bukan hilang dari daftar.
- `lib/dateJakarta.ts` diekstrak dari `lib/streak.ts` (helper `jakartaDateString`/`yesterdayJakartaDateString`, tetap di-re-export dari `lib/streak.ts`) untuk memutus circular import `streak.ts -> xp.ts -> league.ts -> streak.ts` yang muncul begitu `awardXp` perlu update entri liga mingguan tiap kali XP bertambah.
- `lib/notifications.ts` (dan `lib/webPush.ts` di baliknya) sengaja **tidak** diimpor dari `lib/league.ts` — modul itu crash saat di-import kalau env VAPID belum di-set, dan `lib/league.ts` dipanggil dari `awardXp` di setiap jawaban benar. `finalizePreviousWeekRankings` di `lib/league.ts` hanya mengunci ranking final; pengiriman notifikasi dilakukan di route cron (`pages/api/cron/league-finalize.ts`), sama seperti pola `cron/streak-reminder.ts` yang sudah ada.
- Streak wager: menang me-refund 2x XP yang dipertaruhkan lewat `awardXp` (masuk `XpLog` & ikut terhitung di liga mingguan berjalan); kalah cukup membiarkan XP yang sudah didebit saat wager dipasang hilang, tanpa langkah forfeit terpisah.

### 8.2 AI & Personalisasi Lanjutan (✅ selesai, 14 Agu 2026)

Perluasan dari fitur generate-soal AI (DeepSeek) yang sudah ada — rule-based berbasis data `QuestionAnswer` yang sudah dikumpulkan, bukan full adaptive-testing engine (IRT) dari nol.

- [x] Refactor client DeepSeek jadi reusable di `lib/ai.ts` (`generateQuestions`, `generateHint`, `generateWeeklySummary` berbagi satu `callDeepSeek` internal) — `pages/api/admin/questions/generate.ts` sekarang cuma auth/validasi/pemetaan error, perilaku & response shape tidak berubah
- [x] Hint otomatis AI setelah user jawab salah (bukan langsung kasih kunci jawaban) — di `pages/api/quizzes/attempts/[attemptId]/answer.ts` (solo & duel, reuse endpoint yang sama), pelengkap `correctAnswer`/`explanation` yang sudah ada, bukan pengganti
- [x] Rekomendasi latihan personal berbasis agregasi `QuestionAnswer` existing (kategori/soal yang sering salah) — `lib/recommendations.ts`, rule-based murni (tanpa panggilan AI), band minimal 3 sampel per kategori supaya tidak menyesatkan
- [x] Ringkasan performa mingguan AI-generated dikirim via notifikasi (reuse `lib/notifications.ts` + push) — `pages/api/cron/weekly-ai-summary.ts`, dipicu Vercel Cron tiap Senin dini hari WIB setelah `cron/league-finalize`
- [x] AI insight bersifat **opt-in** — tidak mengubah default privasi user — field baru `User.aiInsightsEnabled` (`@default(false)`), satu toggle (`AiInsightsToggle` di `app/profile/`) menggerbang hint, rekomendasi, & ringkasan mingguan sekaligus lewat `pages/api/users/ai-insights.ts`

- Endpoint & model DeepSeek (`https://api.deepseek.com/chat/completions`, `deepseek-chat`) tetap konstanta di `lib/ai.ts`, bukan env var baru — hanya `DEEPSEEK_API_KEY` yang dibutuhkan, sudah ada sejak fitur generate-soal.
- Error mapping generate-soal dipertahankan persis: `DeepSeekApiError` → 502 "DeepSeek API error. Coba lagi.", `AiFormatError` → 500 dengan pesan aslinya, error lain (mis. `JSON.parse` gagal) → 500 generik — supaya refactor ke `lib/ai.ts` tidak mengubah kontrak API yang sudah dipakai `GenerateForm.tsx`.
- Hint generation dibungkus try/catch non-fatal — gagal generate (DeepSeek down, dll) tidak pernah menggagalkan flow jawab-soal utama, cukup `hint` kosong di respons.
- Rekomendasi latihan **tidak** memanggil AI sama sekali (murni agregasi Postgres via Prisma) — sesuai catatan pembuka 8.2, ini rule-based, bukan bagian dari kuota/latensi DeepSeek.

### 8.3 Komunitas & Konten Buatan Pengguna (Discovery Kuis Publik)

Terinspirasi dari Sporcle — library besar + konten komunitas jadi motor pertumbuhan jangka panjang, bukan cuma konten dari admin.

- [x] Field baru di model `Quiz`/paket soal: `isPublic`, kepemilikan eksplisit (`authorId`) — **catatan (11 Okt 2026):** kepemilikan eksplisit sudah ada lewat `createdById`/`createdBy` sejak Fase 2, jadi tidak ada field baru untuk itu. Field baru: `isPublic`, `isFlagged`, `editorsPick`, `ratingAvg`, `ratingCount` (migrasi `20261011060251_add_quiz_discovery`)
- [x] Model baru `QuizRating` (userId, quizId, rating, comment opsional) atau like-count sederhana — `rating` 1-5 + `comment` opsional, `@@unique([quizId, userId])` (submit ulang = update, bukan entri baru)
- [x] Halaman discovery publik: `app/quiz/discover/` — filter kategori, sort populer/rating/terbaru — plus halaman detail `app/quiz/discover/[quizId]/` dengan form rating
- [x] Moderasi: admin bisa unpublish/flag kuis publik (reuse pola moderasi chat kompetisi di Fase 5.2) — `components/QuizDiscoveryToggles.tsx` di `app/admin/quizzes/page.tsx`, pola soft-flag sama seperti `ChatMessage.deleted`
- [x] Rate limit submit rating (reuse `lib/rateLimit.ts`) — `pages/api/quizzes/[quizId]/rating.ts`, 10 request/60 detik per user
- [x] Kurasi manual ("Pilihan Editor") sebagai jalur discovery tambahan di luar sort algoritmik populer/rating/terbaru (ditambahkan dari riset benchmarking 13 Agu 2026: Sporcle menghindari masalah "rekomendasi kurang nyambung" dengan menggabungkan kurasi manual + algoritmik, bukan algoritmik saja) — sort `pilihan` terpisah dari `populer`/`rating`/`terbaru`, bukan dicampur ke dalam skornya

**Status:** ✅ Selesai (11 Okt 2026), PR #51.

**Catatan scope (11 Okt 2026):** pembuatan kuis tetap admin-only (tidak diubah) — discovery ini untuk kuis yang **sudah ada** dan ditandai publik oleh admin, bukan jalur submission konten dari user biasa. Membuka pembuatan kuis ke semua user (UGC penuh, sesuai framing awal "konten komunitas") adalah perubahan model izin yang lebih besar dan belum diputuskan terpisah.

### 8.4 Monetisasi Freemium Hybrid (Revisi 7.3)

QuizUp tumbuh sampai 80 juta user tapi tutup karena bergantung ads-only tanpa layer monetisasi lain. Tren edtech 2026 menunjukkan model hybrid (freemium + subscription) lebih tahan lama dibanding single-channel.

- [x] Tier gratis vs **Langganan Organizer** (batas kompetisi per bulan untuk tier gratis; tanpa batas + export XLSX lanjutan + branding kustom untuk tier berbayar)
- [ ] Entry fee per-kompetisi tetap tersedia sebagai opsi tambahan (bukan wajib) via Midtrans, khusus kompetisi berhadiah — melanjutkan rencana 7.3 awal sebagai pelengkap, bukan satu-satunya jalur monetisasi. **Ditunda (23 Des 2026):** butuh akun merchant dan status legal bisnis; sengaja tidak disentuh di sprint 8.4.
- [x] Model baru: `Subscription` (teamId, plan, status, periodEnd) — migrasi `add_team_subscription`

**Status:** ✅ Langganan Organizer selesai (23 Des 2026). Entry fee Midtrans masih ditunda.

**Keputusan bisnis (23 Des 2026):**

- **Langganan per tim**, bukan per user: `Subscription.teamId` unik, dan semua kompetisi milik tim memakai kuota tim itu.
- **Tier gratis 3 kompetisi per bulan kalender (WIB)**, menghitung semua kompetisi yang dibuat bulan itu apa pun statusnya. Menghapus kompetisi yang belum dimulai mengembalikan kuota. Tier berbayar tanpa batas.
- **Rp 100.000/bulan**, hanya angka tampilan (`ORGANIZER_PRICE_IDR` di `lib/subscription.ts`), tidak dipakai di logika.
- **Upgrade manual oleh admin** di `/admin/subscriptions` setelah pembayaran diterima di luar aplikasi. Tidak ada payment gateway, checkout, atau webhook.
- **Ketua tim membuat dan mengelola kompetisinya sendiri** (`/team`): edit, undang, mulai, isi/koreksi hasil, selesaikan, hapus, export. Broadcast, moderasi chat, dan inisialisasi kuis live tetap khusus admin. Kompetisi buatan admin tetap kompetisi platform (`organizerTeamId` null) tanpa kuota.
- **Langganan berakhir:** branding dan sponsor disembunyikan, datanya disimpan dan muncul lagi setelah diperpanjang.

**Catatan implementasi (23 Des 2026):**

- Status efektif selalu dihitung dari `plan` + `status` + `periodEnd` saat dibaca (`isOrganizerActive`), jadi langganan berhenti tepat waktu tanpa cron.
- Kuota dicek di dalam transaksi yang mengunci baris `Team` (`SELECT ... FOR UPDATE`), supaya request bersamaan tidak bisa menembus batas.
- Branding: logo dan nama tim, nama tampilan khusus, warna aksen, dan satu sponsor utama per kompetisi (nama, logo, tautan) di halaman kompetisi, scoreboard, dan file export.
- Export lanjutan: performa per peserta, analisis soal, dan rekap semua kompetisi tim. Export untuk ketua tim tidak memuat email peserta.
- **Profil demografis peserta dicoret dari sprint ini (23 Des 2026)** — implementasi awal (tabel `UserDemographics` + agregat `DemographicsSnapshot`, opt-in dengan persetujuan yang bisa dicabut) sudah secara teknis solid (derau acak, ambang kelompok minimal 10 orang, dibekukan per export), tapi mengumpulkan data gender/tahun lahir/negara/provinsi perlu tinjauan izin orang tua untuk pengguna di bawah umur terhadap UU PDP sebelum diputuskan, dan itu di luar scope sprint ini. Diajukan ulang terpisah kalau memang mau dilanjutkan.
- Ketua tim hanya bisa memakai paket kuis yang ditandai publik oleh admin, supaya soal yang belum dirilis tidak terbuka.
- Statistik match di `/leaderboard` hanya menghitung kompetisi platform, karena ketua tim mengisi hasil kompetisinya sendiri.

### 8.5 Mode Gameplay Asinkron (Solo & Duel)

**Tujuan:** Tutup gap terbesar dari riset benchmarking web vs mobile (13 Agu 2026) — kuis Adu Pintar untuk user umum saat ini 100% live/sinkron via Socket.io (mode async cuma ada di modul Sekolah/Asesmen), sementara hampir semua kompetitor sejenis (Quizizz, Blooket, Duolingo, Trivia Crack) punya jalur bermain tanpa perlu pemain lain online bersamaan.

- [x] Mode kuis solo/self-paced: reuse bank soal & model `Quiz` yang sudah ada, jalan tanpa room Socket.io — user bisa mulai kapan saja
- [x] Mode duel asinkron 1v1: giliran bergantian, didorong via push notification (reuse `lib/webPush.ts`/`lib/notifications.ts` dari Fase 7.1)
- [x] Integrasi ke sistem XP/streak yang sudah ada (Fase 8.1) — pengalaman poin tetap konsisten lintas mode

**Status:** ✅ Selesai (13 Agu 2026).

- Model baru: `QuizAttempt`/`QuizAttemptAnswer` (satu attempt = satu giliran, question order & option order diacak deterministik per-attempt lewat seeded shuffle, jadi stabil kalau di-refresh tanpa perlu disimpan ke DB), `Duel` (challenger/opponent/quizId/status/winnerId). Constraint `@@unique([userId, quizId, duelId])` di `QuizAttempt` mencegah race dua attempt dibuat bersamaan untuk giliran duel yang sama (ditemukan & diperbaiki saat verifikasi end-to-end — Postgres menganggap tiap NULL berbeda di unique index, jadi tidak membatasi replay solo).
- Ekstraksi `lib/quizEngine.ts` (soal/shuffle/grading, dipakai bersama live Socket.io & solo/duel) dan `lib/quizCompletion.ts` (urutan "kuis selesai" — QuizResult + ActivityFeed + XP + streak — sama persis untuk live/solo/duel lewat `QuizResultSource`) dari `pages/api/socket.ts`, supaya XP/streak konsisten lintas mode tanpa fork logic. Live-mode behavior diverifikasi tidak berubah lewat regression test + replay manual sebelum lanjut ke fitur baru.
- Duel = dua `QuizAttempt` yang ditautkan lewat `duelId`, dimainkan berurutan (bukan real-time per-soal) — cocok dengan Follow yang sudah ada (syarat saling follow untuk menantang) dan `createNotifications` (tantangan/giliran/hasil, push + in-app).
- UI baru: `app/solo/**` (`SoloRunner` client component, tanpa `useSocket`), `app/duel/**` (inbox, tantang teman, detail, halaman main — reuse `SoloRunner` yang sama untuk giliran duel).
- Diverifikasi end-to-end lewat browser (dua sesi user terpisah untuk duel): tantang → terima → main gantian → hasil skor & pemenang terhitung benar; solo: mulai → jawab → selesai → skor/XP/streak tersimpan, resume setelah refresh berfungsi.

### 8.6 Distribusi Mobile — Penyempurnaan PWA

**Tujuan:** Perkecil gap opt-in push & re-engagement PWA vs native tanpa perlu pindah ke app native, berdasarkan riset PWA vs native 2026 dari benchmarking 13 Agu 2026.

- [x] Tunda permintaan izin push notification sampai setelah momen bernilai (mis. user selesai kuis/kompetisi pertama), bukan langsung saat register — `components/EngagementPrompt.tsx`, dipasang di layar "selesai" (`app/quiz/[quizId]/page.tsx` untuk live, `app/solo/[quizId]/SoloRunner.tsx` untuk solo & duel karena duel reuse komponen ini). **Catatan audit (11 Okt 2026):** `PushNotificationToggle.tsx` dari 7.1 sebelumnya tidak pernah di-render di mana pun — checkbox `[x]` lama untuk "Toggle aktif/nonaktif di UI" tidak akurat; baru sekarang benar-benar tersambung ke UI.
- [x] Prompt "add to home screen" yang muncul di momen bernilai (mis. setelah menang match pertama), bukan di landing page — `hooks/useInstallPrompt.ts` (singleton modul menangkap `beforeinstallprompt` sedini mungkin lewat `components/InstallPromptCapture.tsx` di root layout) + kartu di `EngagementPrompt.tsx` yang sama, muncul di layar "selesai" setelah push (kalau ada) dibereskan. Dismiss per jenis prompt disimpan di `sessionStorage` (bukan `localStorage`) supaya tidak mengganggu di setiap kuis selesai tapi tidak permanen menyembunyikannya.
- [x] Definisikan trigger eksplisit kapan strategi native dievaluasi ulang (melengkapi trigger teknis Socket.io di [Keputusan Router](#keputusan-router)). Ditetapkan 29 Des 2026. Evaluasi ulang bila salah satu terpenuhi:
  1. **Kebutuhan nyata:** ada fitur penting yang terbukti tidak bisa dilakukan PWA, atau sekolah/penyelenggara mensyaratkan aplikasi dari toko aplikasi.
  2. **Angka:** minimal 1.000 pengguna aktif dalam 30 hari, **dan** kurang dari 20% di antaranya punya `PushSubscription`, pada dua pemeriksaan berturut-turut.

  Diperiksa pemilik produk tiap tiga bulan. Pengguna aktif dihitung dari `Streak.lastActiveDate`, jadi hanya mencakup yang bermain kuis; jenis perangkat tidak dicatat. Terpenuhinya kriteria berarti dikaji ulang, bukan langsung membangun aplikasi native. Angka-angka ini pertimbangan awal, bukan hasil riset.

**Status:** ✅ Selesai. Dua item pertama 11 Okt 2026 (PR #44); kriteria evaluasi ulang native ditetapkan 29 Des 2026.

### Dasar Riset Fase 8

Temuan kajian kompetitor yang mendasari prioritas di atas:

| Sumber                   | Temuan relevan                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| Duolingo                 | Streak 7+ hari → retensi 2.4x; liga mingguan matchmaking-based → completion +25%         |
| Kahoot/Quizizz/Blooket   | Variasi mode live vs self-paced; game mode custom menaikkan engagement solo play         |
| QuizUp (gagal, 2021)     | 80 juta user tapi tutup — monetisasi ads-only tanpa layer premium/subscription           |
| HQ Trivia (gagal, 2020)  | Over-ekspansi ke banyak spin-off, kehilangan fokus produk inti                           |
| Sporcle (masih bertahan) | Sukses jangka panjang lewat library besar & konten buatan komunitas                      |
| Riset monetisasi edtech  | Model hybrid (freemium + subscription) lebih tahan lama dibanding single-channel di 2026 |

### Pembaruan Riset — Fokus Web vs Mobile (13 Agu 2026)

Kajian lanjutan yang secara eksplisit membedah pengalaman web vs mobile (Kahoot, Quizizz, Blooket, Trivia Crack, HQ Trivia, Duolingo, Sporcle, Challonge/Toornament, plus tren lockdown browser untuk asesmen). Hasil lengkap ada di artifact benchmarking sesi ini; ringkasan temuan yang masuk roadmap:

| Temuan                                                                                           | Masuk ke item roadmap                     |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| Quizizz/Blooket/Duolingo/Trivia Crack semua punya mode self-paced/asinkron; Adu Pintar 100% live | 8.5 (baru)                                |
| Duolingo "streak wager" berkorelasi +14% retensi hari-14                                         | 8.1 slice 2 (tambahan)                    |
| Sporcle: kurasi manual + algoritmik menghindari rekomendasi kurang nyambung                      | 8.3 (tambahan)                            |
| Challonge/Toornament sama-sama lemah di pengelolaan bracket dari HP (mobile-first admin)         | Dipertimbangkan → turnamen (catatan baru) |
| PWA opt-in push 10–15% lebih rendah dari native; install ke home screen berkorelasi dg DAU       | 8.6 (baru)                                |
| Tren lockdown browser 2026 bergeser ke anti-cheat privasi edge-first                             | Sekolah Fase 2 M2 (tambahan)              |

### Dipertimbangkan, Belum Diprioritaskan

Dua temuan riset relevan tapi sengaja tidak masuk Fase 8 (dicatat agar tidak hilang untuk evaluasi Fase 9+):

- **i18n / multi-bahasa** — ditunda karena target pasar masih domestik Indonesia; investasi arsitektur (routing, konten DB) baru sepadan kalau ada rencana ekspansi regional.

  > **Catatan (24 Des 2026):** Item "Format turnamen lanjutan (Swiss/double-elimination) + fair-play/anti-cheat" yang sebelumnya ada di sini dipromosikan jadi sprint aktif — lihat [Fase 9](#fase-9--format-turnamen-lanjutan--fair-play).

---

## Fase 9 — Format Turnamen Lanjutan & Fair-Play

**Tujuan:** Promosikan item "Format turnamen lanjutan (Swiss/double-elimination) + fair-play/anti-cheat" dari daftar "Dipertimbangkan, Belum Diprioritaskan" (riset benchmarking 13 Agu 2026) jadi sprint aktif. Dikerjakan sebagai 2 sprint terpisah untuk format bracket, plus sprint anti-cheat terpisah untuk kompetisi tipe QUIZ.

### 9.1 Format Double-Elimination

- [x] Algoritma bracket murni (tanpa Prisma) di `lib/doubleElimination.ts` — winners bracket, losers bracket (model simplifikasi: tiap ronde losers bracket menggabungkan sisa pemenang ronde losers sebelumnya dengan pecundang baru winners bracket ronde yang sama, dipasangkan berurutan — bukan seeding minor/major round tradisional esports), grand final dengan bracket reset
- [x] Migrasi Prisma: enum `CompetitionFormat.DOUBLE_ELIMINATION`, enum `MatchBracket` (`WINNERS`/`LOSERS`/`GRAND_FINAL`), kolom `Match.bracket` (default `WINNERS`, aman untuk format lama), unique constraint `[participant1Id, participant2Id, competitionId, round, bracket]`
- [x] Sambungkan ke `start.ts` (seeding ronde 1) dan `matches/[matchId].ts` (regenerasi bracket tiap match selesai, idempotent)
- [x] UI: pilihan format baru di form buat kompetisi, label di `CompetitionCard`/profil/invite/`StatusBadge`, dan label bagian bracket (Winners/Losers/Grand Final) di daftar match, live view, scoreboard, serta export Excel (kolom "Babak/Ronde" + juara akhir dari grand final, bukan sekadar ronde dengan nomor terbesar)
- [x] Test unit (`tests/unit/doubleElimination.test.ts`) — konvergensi 2–16 peserta, invariant "tereliminasi = tepat 2 kekalahan", bracket reset, idempotensi — dan integration test `start.ts`/`matches/[matchId].ts`

**Status:** ✅ Selesai & merge ke `master` (24 Des 2026, PR #108, commit `7dd5f10`).

### 9.2 Format Swiss

- [x] Algoritma pairing murni (tanpa Prisma) di `lib/swissSystem.ts` — tiap ronde memasangkan peserta berdasar poin saat ini (menang 3, seri 1, kalah 0 — skala sama dengan ROUND_ROBIN, reuse model `LeagueStanding` & UI klasemen yang sama persis), menghindari pasangan yang sudah pernah main (greedy, bukan matching optimal dengan backtracking — simplifikasi yang didokumentasikan, rematch langka tetap mungkin di skenario yang mepet). Jumlah ronde tetap (`ceil(log2(n))`, formula Swiss standar). Bye otomatis menang untuk peserta ganjil.
- [x] Migrasi Prisma: enum value `CompetitionFormat.SWISS` (tanpa perubahan struktur tabel — reuse `LeagueStanding`/`Match` apa adanya)
- [x] Sambungkan ke `start.ts` (seeding ronde 1 + `LeagueStanding`) dan `matches/[matchId].ts` (regenerasi ronde berikutnya + auto-finish, reuse fungsi standing ROUND_ROBIN yang di-generalisasi jadi `updatePointsStanding`/`reversePointsStanding`). Match bye yang langsung `FINISHED` saat dibuat (tidak lewat handler PUT biasa) dikreditkan poinnya secara manual di titik pembuatannya.
- [x] UI: pilihan format baru di form buat kompetisi, label format, dan panel Klasemen (sebelumnya cuma tampil untuk ROUND_ROBIN) kini juga tampil untuk SWISS di halaman kompetisi, scoreboard, dan detail admin. Sekalian memperbaiki gap yang tertinggal dari sprint 9.1: tombol finish match & validasi wajib-pemenang di `MatchResultEditor.tsx`/`MatchLiveView.tsx` ternyata belum pernah diperluas ke `DOUBLE_ELIMINATION` — sekarang diperbaiki sekaligus (format gugur manapun kini konsisten wajib pilih pemenang manual, tidak ada opsi seri).
- [x] Test unit (`tests/unit/swissSystem.test.ts`) — formula jumlah ronde, seeding, konvergensi 2–16 peserta, seri, idempotensi, dan tingkat rematch yang tetap rendah secara agregat — dan integration test `start.ts`/`matches/[matchId].ts`

**Status:** ✅ Selesai & merge ke `master` (24 Des 2026, PR #109, commit `3e77773`).

### 9.3 Fair-Play / Anti-Cheat untuk Kompetisi QUIZ

Lingkup disepakati (24 Des 2026): berlaku untuk semua kompetisi `CompetitionType.QUIZ` (bukan field "berhadiah" baru — tidak ada field prize di model `Competition`), log anti-cheat bisa dilihat admin **dan** ketua tim penyelenggara.

- [x] Generalisasi model `AntiCheatEvent` (sebelumnya khusus `AssessmentAttempt`) — `attemptId` jadi nullable, tambah `competitionId`/`matchId`/`userId` + relasi, reuse enum `AntiCheatEventType` yang sama
- [x] Endpoint `POST /api/competitions/[id]/matches/[matchId]/cheat-events` — auth memastikan pengirim adalah salah satu peserta match, event diam-diam diabaikan untuk match yang sudah selesai (sama seperti pola Asesmen)
- [x] Hook `useAntiCheatCapture` digeneralisasi (`postUrl` alih-alih `attemptId` khusus Asesmen) dan dipasang di `app/quiz/[quizId]/page.tsx` — aktif hanya saat halaman ini dibuka sebagai match kompetisi (query `matchId`+`competitionId`), tidak untuk sesi kuis santai berdiri sendiri
- [x] Halaman log `app/competitions/[id]/anti-cheat` (admin & ketua tim lewat `canManageCompetition`), dikelompokkan per peserta dengan ringkasan jumlah per tipe event. Link ditambahkan di detail kompetisi admin & tim, hanya untuk kompetisi tipe QUIZ
- [x] Test unit & integration (endpoint baru + regresi jalur Asesmen lama setelah `attemptId` jadi nullable), verifikasi end-to-end terhadap Postgres nyata (termasuk cascade delete)

**Status:** ✅ Selesai & merge ke `master` (24 Des 2026, PR #110, commit `097d414`).

---

## Sekolah — Adu Pintar Versi Sekolah

**Tujuan:** Perluas Adu Pintar dari kompetisi umum menjadi platform lomba & asesmen internal sekolah, dibangun di atas mesin kompetisi/kuis yang sudah ada (bukan fork terpisah).

> **Catatan penamaan:** "Fase 1"/"Fase 2" di sini adalah urutan internal inisiatif Sekolah, **terpisah** dari Fase 1–8 di atas (yang mengacu ke roadmap platform umum). Jangan disamakan.

### Sekolah — Fase 1: Lomba Antar Kelas

**Tujuan:** Fondasi hierarki Sekolah → Kelas, dipakai untuk class meeting (lomba antar kelas dalam satu sekolah) sebelum masuk ke asesmen.

- [x] Model `School` dan `Kelas` (`nickname` terpisah dari `name` resmi, `gradeLevel`, relasi ke `User.kelasId`)
- [x] CRUD admin `School`/`Kelas` + panel "Kelola Siswa" (assign/unassign roster real-time)
- [x] `pages/api/teams/create.ts`: buat tim otomatis dari roster kelas (nama tim default ke `nickname`, leader otomatis)
- [x] `NewCompetitionForm`: checklist kelas saat Tipe Kompetisi = Tim → tim otomatis terbuat dari roster
- [x] 35 test baru; verifikasi end-to-end via browser (buat sekolah → kelas → kelola siswa → checklist di form kompetisi)

**Status:** ✅ Selesai (1 Agu 2026) — merge ke `master`.

### Sekolah — Fase 2: Asesmen (Ujian)

**Tujuan:** Lapisan ujian/asesmen (pretest, posttest, ujian harian, ujian akhir semester) di atas hierarki Sekolah/Kelas Fase 1.

Riset awal menemukan mesin kuis real-time (Socket.io) yang ada punya gap untuk kebutuhan ujian ketat (timer kosmetik di client, tidak ada validasi host di server, bug resolusi `quizId` di jalur tournament) — sehingga dipecah jadi dua milestone: mode async dulu (tidak bergantung pada mesin itu), lalu mode live setelah mesin itu diperkuat.

#### Milestone 1 — Ujian Async Individual

- [x] Model `Assessment`/`AssessmentKelas`/`AssessmentQuestion`/`AssessmentAttempt`/`AssessmentAnswer`/`AntiCheatEvent` — satu attempt per siswa dikunci lewat unique constraint DB, `expiresAt` dihitung sekali saat attempt dibuat
- [x] Enforcement waktu di server (bukan cuma client) — tiap request tulis mengecek ulang `expiresAt`, attempt yang ditinggal difinalisasi via lazy sweep saat rekap dibuka
- [x] Anti-cheat: deteksi tab-switch/blur, blokir copy-paste, event di-batch & di-review guru per attempt
- [x] Admin: CRUD ujian, picker soal (PG/Benar-Salah), target kelas, publish (+ notifikasi), rekap nilai, ekspor Excel
- [x] Siswa: daftar ujian per kelas, halaman info, halaman pengerjaan dengan timer & autosave
- [x] 4 file test baru (231 test lulus total); verifikasi end-to-end via browser — termasuk menemukan & memperbaiki bug layout picker soal (panel tidak scroll internal)

**Status:** ✅ Selesai & merge ke `master` (2 Agu 2026, commit `099aaff`).

**Ditunda dari Milestone 1 (keputusan sadar, bukan gap):**

- [x] ~~Ekspor PDF rekap nilai~~ — selesai, lihat "Susulan Milestone 1 — Ekspor PDF" di bawah (23 Des 2026)
- [x] ~~Grading soal tipe Isian Singkat (`SHORT_ANSWER`)~~ — selesai, lihat "Susulan Milestone 1" di bawah (23 Des 2026)

#### Susulan Milestone 1 — Grading Isian Singkat (`SHORT_ANSWER`)

Item yang sengaja ditunda di atas, dikerjakan setelah 4 keputusan produk diambil:

1. **Partial credit** — guru input poin 0..maksimal per jawaban (bukan cuma benar/salah biner).
2. **Timing skor** — siswa langsung lihat skor sementara (sum soal yang auto-graded) begitu submit;
   begitu guru menilai, skor attempt diperbarui dan siswa dinotifikasi (`ASSESSMENT_SCORE_UPDATED`,
   enum `NotificationType` baru).
3. **Scope** — cuma mode Async (M1) yang dibuka untuk `SHORT_ANSWER`. Ujian yang berisi soal isian
   **diblokir dari mode Live** (M2 Slice B): sesi live cuma punya tombol pilihan, sehingga tanpa blokir
   soal isian tampil sebagai Benar/Salah. Ditegakkan server saat siswa join dan saat guru memulai
   (`assessmentHasShortAnswer`); input teks untuk live bisa menyusul.
4. **UI grading** — per-soal, lintas semua siswa (guru buka satu soal, lihat & nilai jawaban semua
   siswa sekaligus) — bukan per-siswa lintas semua soal.

Implementasi:

- [x] `AssessmentAnswer.isCorrect`/`pointsAwarded` (sudah nullable sejak M1) dipakai apa adanya
      sebagai penanda "menunggu dinilai" — `gradeAndFinalizeAttempt` sekarang melewati (skip) jawaban
      `SHORT_ANSWER` yang tidak kosong alih-alih exact-text match; skor yang dikembalikan jadi skor
      sementara (cuma dari soal yang ter-auto-grade)
- [x] Hapus blokir server-side soal `SHORT_ANSWER` di picker ujian (`questions.ts`) + lebarkan filter
      bank soal (`edit/page.tsx`) + label "Isian" di `AssessmentEditor.tsx`
- [x] Input teks jawaban siswa di `AttemptRunner.tsx` (sebelumnya cuma render radio, tidak ada jalur
      render sama sekali untuk `SHORT_ANSWER` — gap konkret, bukan cuma pembatasan tipe) + indikator
      "skor sementara, menunggu dinilai" di layar selesai
- [x] UI guru baru `/admin/assessments/[id]/grading` (daftar soal Isian Singkat + jumlah menunggu) →
      `/admin/assessments/[id]/grading/[questionId]` (tabel semua jawaban siswa untuk satu soal,
      input poin per baris, simpan batch) — endpoint baru
      `PATCH /api/admin/assessments/[id]/questions/[questionId]/grade`
      (`lib/assessment.ts#gradeShortAnswerBatch`) yang transaksional per-batch: validasi poin
      0..maksimal, update `pointsAwarded`/`isCorrect` tiap jawaban, hitung ulang `AssessmentAttempt.score`,
      lalu caller kirim notifikasi ke siswa yang terdampak
- [x] `maxScore` sekarang dihitung dari jumlah poin sebenarnya tiap soal (`computeAssessmentMaxScore`)
      alih-alih `assessment._count.questions` — simplifikasi lama yang cuma benar kalau semua soal
      1 poin, makin kelihatan salah begitu ada partial credit; dipakai di `AttemptRunner.tsx`, rekap
      admin, dan ekspor Excel (kolom baru "Penilaian": Lengkap/Menunggu)
- [x] Test baru: `tests/api/assessmentGrading.test.ts` (endpoint + `gradeShortAnswerBatch`), update
      `tests/api/assessmentAttempt.test.ts` (kasus submit dengan `SHORT_ANSWER` pending) dan
      `tests/api/assessments.test.ts` (picker sekarang menerima `SHORT_ANSWER`, bukan menolak)

**Status:** ✅ Selesai (23 Des 2026).

#### Susulan Milestone 1 — Ekspor PDF rekap nilai

Item yang sengaja ditunda di atas, dikerjakan setelah 2 keputusan diambil:

1. **Library** — `pdfkit` (MIT, tanpa temuan `npm audit`, tabel bawaan yang pindah halaman sendiri),
   dipilih atas `@react-pdf/renderer` dan `pdfmake` yang lebih besar dan sama-sama memakai `pdfkit`
   sebagai mesinnya.
2. **Isi** — versi ringkas untuk dicetak (arsip / kepala sekolah), bukan salinan Excel: tanpa email,
   jam mulai/submit, dan event anti-cheat. Karena memuat nilai semua siswa, dokumen ini tidak
   ditujukan untuk dibagikan ke orang tua.

- [x] `GET /api/admin/assessments/[id]/export-pdf` (admin-only) + generator `lib/assessmentPdf.ts`
- [x] Tombol "Export PDF" di halaman rekap, di sebelah "Export Excel"
- [x] Test `tests/api/assessmentExportPdf.test.ts`; verifikasi via browser di dev server dan production build

**Status:** ✅ Selesai (23 Des 2026).

#### Milestone 2 — Ujian Live

**Slice A — Perkuat Mesin Kuis Live (Socket.io)** (✅ selesai, 8 Sep 2026)

- [x] Perbaiki bug resolusi `quizId` di jalur tournament quiz (`pages/api/socket.ts`) — saat ini quizId yang dipakai sebenarnya adalah `Match.id`, bukan `Quiz.id` asli
- [x] Server-side timer enforcement di mesin Socket.io (saat ini timer murni kosmetik di client, host manual klik "berikutnya")
- [x] Host-authority enforcement di server (saat ini semua event `start-quiz`/`next-question` tidak divalidasi siapa host-nya)

Saat menelusuri item di atas ditemukan bug produksi yang belum tercatat: handler `start-quiz`
men-destructure `{ quizId, quizDbId }` dari argumen, padahal client selalu emit `quizId` sebagai
string polos sejak fitur turnamen kuis dibuat (2 Jun 2026) — destructuring object dari string
primitif selalu menghasilkan `undefined`, sehingga **kuis live (standalone maupun turnamen) macet
permanen di lobby, tidak pernah benar-benar bisa dimulai**. Diperbaiki sekaligus dengan tiga item
di atas (satu akar masalah — lihat `CHANGELOG.md`). Logika handler diekstrak dari
`pages/api/socket.ts` ke `lib/socketQuizHandlers.ts` (pola sama seperti `lib/quizEngine.ts`) supaya
bisa ditest dengan `http` server + `socket.io-client` asli, bukan cuma mock. Diverifikasi juga
manual end-to-end terhadap dev server sungguhan (bukan cuma test otomatis) — lewat verifikasi itu
ditemukan & diperbaiki race disconnect yang bisa menyisakan player "hantu" di room state dan
membuat auto-advance mendorong soal terus-menerus di room yang sudah ditinggal.

**Ditemukan saat Slice A, sekarang sudah diperbaiki:** `lib/roomStore.ts` `updateRoom` dulu
baca-ubah-tulis yang tidak atomik terhadap Redis, sehingga dua event nyaris bersamaan (mis. dua
join, atau join vs disconnect) bisa saling menimpa. Sekarang `updateRoom` memakai compare-and-set
lewat script Lua dengan token revisi dan retry, `join-room`/`join-spectator`/`disconnect` menulis
pada data terbaru, dan penghapusan room kosong hanya terjadi kalau room masih kosong saat itu
(lihat `CHANGELOG.md`).

**Slice B — Sambungkan mode Live ke `Assessment`** (✅ selesai, 10 Sep 2026)

- [x] Sesi live untuk sebuah `Assessment` — reuse penuh mesin Socket.io Slice A (room ephemeral di
      Redis, key = `Assessment.id`), **tanpa migrasi Prisma baru sama sekali**: admin jadi host lewat
      `join-spectator` (role `ADMIN` divalidasi server-side dari JWT — tidak ada role guru terpisah di
      app ini), siswa join lewat `join-room` yang sudah ada. Hasil per-siswa jadi permanen lewat
      `AssessmentAttempt`/`AssessmentAnswer` Milestone 1 — dibuat saat host klik "Mulai" untuk tiap
      siswa yang sudah di lobby (siswa yang join setelah sesi dimulai ditolak, keputusan sadar — bukan
      gap), lalu dinilai lewat `gradeAndFinalizeAttempt` M1 dipakai apa adanya (`lib/assessment.ts`)
      supaya semua UI admin M1 yang sudah ada (rekap, export Excel, detail per-attempt) otomatis
      bekerja untuk hasil sesi live tanpa perubahan.
- [x] UI guru: `/admin/assessments/[id]/live` — roster, mulai/lanjut soal, skor real-time (host-only)
- [x] UI siswa: `/assessments/[id]/live` — eligibility (published, jendela waktu, target kelas,
      belum pernah attempt) dicek sebelum join, sama seperti M1
- [x] Skor & status benar/salah **disembunyikan dari siswa selama sesi berjalan** (keputusan
      produk) — siswa cuma lihat "tersimpan", skor final cuma untuk dirinya sendiri setelah sesi
      selesai (bukan ranking kelas, konsisten dengan M1 yang juga tidak pernah menunjukkan skor siswa
      lain); host tetap lihat progres penuh secara real-time
- [x] XP/streak **diberikan** untuk sesi live selesai (keputusan produk, sengaja beda dari mode
      async yang tidak pernah memberi XP) — lewat `finishLiveAssessmentAttempt` baru, bukan `QuizResult`
      (assessmentId bukan `Quiz.id` asli)
- [x] Anti-cheat saat sesi live: reuse penuh capture logic M1 (diekstrak jadi hook
      `hooks/useAntiCheatCapture.ts`, dipakai `AttemptRunner.tsx` & halaman live baru) + endpoint HTTP
      M1 yang sudah ada (`/api/assessments/attempts/[attemptId]/events`) — nol perubahan backend

**Bug produksi kedua yang ditemukan** (di luar scope awal, ditemukan lewat verifikasi manual
end-to-end terhadap dev server sungguhan — bukan test otomatis): `io.use` middleware Socket.io
(`lib/socketQuizHandlers.ts`, ada sejak fitur live pertama kali dibuat) memanggil `getToken({req:
socket.request, ...})`, tapi next-auth v4's `SessionStore` cuma baca `req.cookies` (objek/Map ala
Next.js) — **tidak pernah** fallback ke parsing header `Cookie` mentah. `socket.request` adalah raw
`http.IncomingMessage` dari koneksi Socket.io (di-handle engine.io langsung di atas `net.Server`, di
luar request pipeline Next.js) yang tidak pernah punya `req.cookies`. **Akibatnya `socket.data.userId`
selalu `null` untuk SEMUA user yang login, di semua mode kuis live, sejak fitur ini pertama kali
dibuat** — silent, karena guest name-based play tetap terasa jalan normal tanpa userId terverifikasi
(cuma fitur yang bergantung padanya diam-diam tidak pernah jalan: `QuestionAnswer.userId`,
`awardXp` per jawaban benar, notifikasi `join-user`). Baru kelihatan sekarang karena Slice B
menambah pengecekan `socket.data.role === 'ADMIN'` yang bergantung penuh pada token terverifikasi.
Diperbaiki dengan parsing manual header `Cookie` jadi objek sebelum dipanggilkan ke `getToken`.

**Status:** ✅ Selesai (10 Sep 2026).

---

---

## Keputusan Router

**Status saat ini (diverifikasi 13 Agu 2026): Hybrid — App Router untuk seluruh UI, Pages Router khusus API.**

Keputusan ini bolak-balik dua kali sebelum settle di posisi sekarang:

1. **Fase 2 (1 Jun 2026):** migrasi awal ke App Router.
2. **Rollback (9 Jun 2026):** auth & halaman utama dikembalikan ke Pages Router — Socket.io custom server saat itu tidak kompatibel dengan App Router middleware, dan `getServerSession`+`authOptions` lebih mudah dipakai lewat `getServerSideProps`.
3. **Migrasi ulang ke App Router (sebelum 1 Agu 2026):** seluruh UI dipindah balik ke App Router asli — `app/**/page.tsx` jadi async Server Component, `getServerSession(authOptions)` dipanggil langsung tanpa `req`/`res`. Socket.io custom server **tetap** di `pages/api/socket.ts`, karena App Router route handler tidak bisa menjalankan custom server Socket.io — itu satu-satunya alasan `pages/` masih dipertahankan.

**Keputusan final:** `pages/` hanya berisi `api/*` (termasuk `socket.ts`) — tidak ada file `.tsx` UI di `pages/`. Seluruh route UI (`/`, `/competitions`, `/admin/*`, dst.) ada di `app/`. Setiap `page.tsx` baru yang query Prisma wajib punya `loading.tsx` sejajar (primitive di `components/skeletons/Skeleton.tsx`) supaya Next.js streaming fallback instan alih-alih blocking navigasi.

Strategi jangka panjang: tetap hybrid ini selama Socket.io masih jadi backbone real-time. Evaluasi ulang kalau nantinya beralih ke WebSocket provider terpisah (mis. Pusher/Ably) yang bisa jalan di App Router route handler. Detail pola auth ada di `CLAUDE.md` bagian "Pola Auth".

---

## Fitur di Luar Roadmap Awal

Fitur-fitur berikut diimplementasikan selama pengembangan tetapi belum ada di roadmap asli. Detail lengkap ada di `CHANGELOG.md`. Untuk fitur tambahan pasca-Fase 6, lihat subseksi "Fitur tambahan Fase 7" di atas.

| Fitur                                                                                                                          | Selesai            |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------ |
| Sistem manajemen soal kuis (bank soal, kategori, tingkat kesulitan)                                                            | 2 Jun 2026         |
| Import soal massal dari file XLSX                                                                                              | 3 Jun 2026         |
| Multi-stage quiz (kuis bertingkat dalam satu sesi)                                                                             | 3 Jun 2026         |
| Timer adaptif per tingkat kesulitan                                                                                            | 9 Jun 2026         |
| Halaman paket soal untuk admin                                                                                                 | 9 Jun 2026         |
| Undangan peserta kompetisi via email (token 7 hari)                                                                            | sebelum 9 Jun 2026 |
| OAuth Google via NextAuth                                                                                                      | sebelum 9 Jun 2026 |
| Audit & overhaul UI (navbar mobile, `StatusBadge` terpusat, ikon SVG, fix service worker aktif di dev, whitelist avatar OAuth) | 15 Agu 2026        |
| Panduan admin Bank Soal (dokumen DOCX)                                                                                         | 15 Agu 2026        |

---

## Urutan Prioritas

```
Fase 1 (Fondasi)  →  Fase 2 (Arsitektur)  →  Fase 3 (Fitur)  →  Fase 4 (Polish)  →  Fase 5 & 6  →  Fase 7  →  Fase 8
   ~3-4 minggu          ~4-6 minggu             ~4-6 minggu         ~3-4 minggu        bebas         bebas     bebas
```

Selesaikan Fase 1 sepenuhnya sebelum masuk Fase 2. Fase 3 bisa dikerjakan item per item tanpa urutan ketat.
Fase 4–6 bisa dikerjakan per item sesuai prioritas. Fase 7 (7.1–7.2) sudah selesai; 7.3 (monetisasi) direvisi
di Fase 8.4. Fase 8 (8.1–8.3, 8.5–8.6) bisa dikerjakan item per item; 8.4 (langganan)
sudah selesai, sisanya entry fee Midtrans yang ditunda. Fase 9 (promosi dari "Dipertimbangkan, Belum
Diprioritaskan"): 9.1 (double-elimination), 9.2 (Swiss), dan 9.3 (anti-cheat QUIZ) selesai.

---

## Status

| Fase | Item                                                    | Status                                                  |
| ---- | ------------------------------------------------------- | ------------------------------------------------------- |
| 1    | Validasi Input (Zod)                                    | ✅ Selesai (31 Mei 2026)                                |
| 1    | Migrasi ke PostgreSQL                                   | ✅ Selesai (31 Mei 2026)                                |
| 1    | Tailwind CSS                                            | ✅ Selesai (31 Mei 2026)                                |
| 1    | Testing (Vitest)                                        | ✅ Selesai (31 Mei 2026)                                |
| 1    | Amankan /api/dev/make-admin                             | ✅ Selesai (31 Mei 2026)                                |
| 2    | Migrasi App Router                                      | ✅ Selesai (1 Jun 2026)                                 |
| 2    | Redis untuk Socket state                                | ✅ Selesai (1 Jun 2026)                                 |
| 2    | NextAuth.js                                             | ✅ Selesai (1 Jun 2026)                                 |
| 3    | Match real-time                                         | ✅ Selesai (2 Jun 2026)                                 |
| 3    | Sistem notifikasi                                       | ✅ Selesai (2 Jun 2026)                                 |
| 3    | History & statistik                                     | ✅ Selesai (2 Jun 2026)                                 |
| 3    | Upload avatar                                           | ✅ Selesai (2 Jun 2026)                                 |
| 4    | Persistensi skor kuis                                   | ✅ Selesai (2 Jun 2026)                                 |
| 4    | Turnamen kuis                                           | ✅ Selesai (2 Jun 2026)                                 |
| 4    | Production-ready (deploy, rate limit, Sentry, test)     | ✅ Selesai (2 Jun 2026)                                 |
| 5    | Sistem pertemanan / follow                              | ✅ Selesai (2 Jun 2026)                                 |
| 5    | Chat kompetisi                                          | ✅ Selesai (2 Jun 2026)                                 |
| 5    | Share hasil                                             | ✅ Selesai (2 Jun 2026)                                 |
| 6    | Statistik platform (admin dashboard)                    | ✅ Selesai (2 Jun 2026)                                 |
| 6    | Manajemen user                                          | ✅ Selesai (2 Jun 2026)                                 |
| 7    | Notifikasi push                                         | ✅ Selesai (12 Jun 2026)                                |
| 7    | Mobile PWA                                              | ✅ Selesai (12 Jun 2026)                                |
| 7    | Monetisasi (entry fee via Midtrans)                     | 🔄 Direvisi → Fase 8.4 (1 Agu 2026)                     |
| 8    | Gamifikasi & retensi — slice 1 (XP, streak)             | ✅ Selesai (1 Agu 2026)                                 |
| 8    | Gamifikasi & retensi — slice 2 (liga, achievement)      | ✅ Selesai (14 Agu 2026)                                |
| 8    | AI & personalisasi lanjutan                             | ✅ Selesai (14 Agu 2026)                                |
| 8    | Komunitas & konten buatan pengguna (discovery)          | ✅ Selesai (11 Okt 2026) — lihat catatan scope di 8.3   |
| 8    | Monetisasi freemium hybrid                              | ✅ Langganan selesai (23 Des 2026); entry fee ditunda   |
| 8    | Mode gameplay asinkron (solo & duel)                    | ✅ Selesai (13 Agu 2026)                                |
| 8    | Distribusi mobile — penyempurnaan PWA                   | 🔄 Sebagian (11 Okt 2026) — 2/3 item selesai, lihat 8.6 |
| —    | **Sekolah** Fase 1 — Lomba Antar Kelas                  | ✅ Selesai (1 Agu 2026)                                 |
| —    | **Sekolah** Fase 2 M1 — Ujian Async Individual          | ✅ Selesai & merge (2 Agu 2026)                         |
| —    | **Sekolah** Fase 2 M2 Slice A — Perkuat Mesin Live      | ✅ Selesai (8 Sep 2026)                                 |
| —    | **Sekolah** Fase 2 M2 Slice B — Live ke Assessment      | ✅ Selesai (10 Sep 2026)                                |
| —    | **Sekolah** Fase 2 M1 (susulan) — Grading Isian Singkat | ✅ Selesai (23 Des 2026)                                |
| 9    | Format turnamen double-elimination                      | ✅ Selesai & merge (24 Des 2026, PR #108)               |
| 9    | Format turnamen Swiss                                   | ✅ Selesai & merge (24 Des 2026, PR #109)               |
| 9    | Fair-play / anti-cheat kompetisi QUIZ                   | ✅ Selesai & merge (24 Des 2026, PR #110)               |
