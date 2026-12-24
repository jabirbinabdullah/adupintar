# Changelog — Adu Pintar

Semua perubahan signifikan pada proyek ini dicatat di sini.
Format mengikuti [Keep a Changelog](https://keepachangelog.com/id/1.0.0/).

---

## [Unreleased]

### Ditambahkan

- **Deploy ke server Linux** — panduan `docs/deploy-linux.md` dan berkas `deploy/linux/`: skrip deploy per rilis dengan pemulihan otomatis, layanan dan jadwal systemd (cron, cadangan database), dan contoh Nginx. Database memakai PostgreSQL lokal, Redis tetap Upstash. Jalur deploy Vercel tidak berubah.
- **Fair-play / anti-cheat untuk kompetisi tipe Kuis** (promosi dari "Dipertimbangkan, Belum Diprioritaskan" di `ROADMAP.md`): deteksi pindah tab/jendela tidak fokus dan percobaan copy-paste selama match live kompetisi `CompetitionType.QUIZ`, diperluas dari fitur anti-cheat Asesmen (Sekolah Fase 2 M1) yang sudah ada. Model `AntiCheatEvent` digeneralisasi (`attemptId` jadi opsional, tambah `competitionId`/`matchId`/`userId`) supaya satu tabel dipakai bersama. Hook `useAntiCheatCapture` digeneralisasi (`postUrl` generik) dan dipasang di halaman kuis live (`app/quiz/[quizId]`), aktif hanya saat dibuka sebagai match kompetisi. Log event bisa dilihat admin dan ketua tim penyelenggara lewat halaman baru `/competitions/[id]/anti-cheat`, dikelompokkan per peserta.
- **Migrasi database otomatis di deploy production** — Vercel menjalankan `npm run vercel-build`, yang menambahkan `prisma migrate deploy` hanya untuk build production. Deploy preview dan build lokal/CI tidak menyentuh database. Lihat `docs/rilis-dan-rollback.md`.
- **Format turnamen Double Elimination** (promosi dari "Dipertimbangkan, Belum Diprioritaskan" di `ROADMAP.md` — sprint 1 dari 2 untuk format turnamen lanjutan): format kompetisi baru `CompetitionFormat.DOUBLE_ELIMINATION` — peserta tereliminasi setelah kalah 2x (sekali di winners bracket, lalu main lagi di losers bracket, atau 2x langsung di losers bracket), diakhiri grand final winners-bracket-champion vs losers-bracket-champion dengan bracket reset kalau juara losers bracket menang match pertama. Algoritma murni (tanpa Prisma, gampang ditest) di `lib/doubleElimination.ts`, disambungkan ke `start.ts` (seeding) dan `matches/[matchId].ts` (regenerasi bracket otomatis tiap match selesai, idempotent). Model baru `MatchBracket` (`WINNERS`/`LOSERS`/`GRAND_FINAL`) di `Match.bracket`. UI daftar match, live view, scoreboard, dan export Excel kini melabeli bagian bracket (bukan cuma nomor ronde, yang tidak unik lintas bracket di format ini).
- **Format turnamen Swiss** (promosi dari "Dipertimbangkan, Belum Diprioritaskan" di `ROADMAP.md` — sprint 2 dari 2 untuk format turnamen lanjutan): format kompetisi baru `CompetitionFormat.SWISS` — tiap ronde memasangkan peserta berdasar poin saat ini (menghindari pasangan yang sudah pernah main), reuse model `LeagueStanding` yang sama persis dengan ROUND_ROBIN (menang 3, seri 1, kalah 0), jumlah ronde tetap mengikuti formula Swiss standar (`ceil(log2(n))`). Algoritma murni di `lib/swissSystem.ts`, disambungkan ke `start.ts` dan `matches/[matchId].ts` (fungsi standing ROUND_ROBIN digeneralisasi jadi `updatePointsStanding`/`reversePointsStanding`, dipakai bersama). Panel Klasemen yang sebelumnya cuma tampil untuk ROUND_ROBIN kini juga tampil untuk SWISS. Sekalian memperbaiki gap dari sprint Double Elimination sebelumnya: tombol finish match & validasi wajib-pemenang di `MatchResultEditor.tsx`/`MatchLiveView.tsx` ternyata belum pernah diperluas ke `DOUBLE_ELIMINATION` (admin bisa submit tanpa pemenang dan baru gagal di server) — sekarang diperbaiki sekaligus.
- **Ekspor PDF rekap nilai ujian** (susulan Sekolah Fase 2 Milestone 1): tombol "Export PDF" di halaman rekap ujian admin, endpoint `GET /api/admin/assessments/[id]/export-pdf` (admin-only, `kelasId` opsional), generator `lib/assessmentPdf.ts` memakai dependency baru `pdfkit`. Versi ringkas untuk dicetak (A4): info ujian, ringkasan peserta/rata-rata/tertinggi/terendah, tabel per kelas lalu nama (nama resmi kelas, status, nilai/skor maksimal dari poin soal, status penilaian), ruang tanda tangan, dan nomor halaman. Jam ditulis dalam WIB. Data mentah (email, waktu, anti-cheat) tetap di ekspor Excel. Test baru: `tests/api/assessmentExportPdf.test.ts`.
- **Sekolah Fase 2 Milestone 1 (susulan) — Grading Isian Singkat (`SHORT_ANSWER`)**: item yang sengaja ditunda saat Milestone 1 (lihat `ROADMAP.md`) sekarang selesai. Picker soal ujian tidak lagi menolak tipe `SHORT_ANSWER`; `AttemptRunner.tsx` sekarang punya input teks untuk tipe ini (sebelumnya tidak ada jalur render sama sekali, bukan cuma dibatasi). Jawaban `SHORT_ANSWER` sengaja tidak di-auto-grade (`gradeAndFinalizeAttempt` membiarkan `isCorrect`/`pointsAwarded` `null` — reuse field yang memang sudah nullable sejak M1) sehingga siswa langsung lihat skor sementara dari soal yang auto-graded, lalu diupdate + dinotifikasi (`ASSESSMENT_SCORE_UPDATED`, enum `NotificationType` baru) begitu guru menilai manual lewat UI baru `/admin/assessments/[id]/grading` (daftar soal isian + jumlah menunggu) → `/admin/assessments/[id]/grading/[questionId]` (nilai per-soal, lintas semua siswa sekaligus, partial credit 0..poin maksimal) lewat endpoint baru `PATCH /api/admin/assessments/[id]/questions/[questionId]/grade` (`lib/assessment.ts#gradeShortAnswerBatch`, transaksional). Ujian yang berisi soal isian **tidak bisa dijalankan sebagai sesi live** (M2 Slice B cuma punya tombol pilihan): server menolak saat siswa join dan saat guru memulai, sebelum `AssessmentAttempt` dibuat, dan UI tidak lagi menawarkan sesi live untuk ujian tersebut. `maxScore` kini dihitung dari jumlah poin sebenarnya (`computeAssessmentMaxScore`), menggantikan simplifikasi lama `assessment._count.questions` yang cuma benar kalau semua soal 1 poin (dipakai juga di rekap admin & ekspor Excel, kolom baru "Penilaian"). Test baru: `tests/api/assessmentGrading.test.ts`.
- **Langganan Organizer per tim** (Fase 8.4) — model `Subscription`, kuota 3 kompetisi per bulan (WIB) untuk tier gratis, dan tanpa batas untuk tier berbayar. Admin mengatur paket, status, dan masa berlaku secara manual di `/admin/subscriptions`; belum ada payment gateway.
- **Halaman `/team`** — ketua tim membuat dan mengelola kompetisinya sendiri, melihat sisa kuota dan status langganan. Endpoint `start`, `finish`, `edit`, `delete`, `poster`, `invite`, dan `matches/[matchId]` kini menerima admin atau ketua tim penyelenggara (`lib/competitionAccess.ts`).
- **Branding dan sponsor** (berbayar) — nama tampilan, warna aksen, logo tim, dan satu sponsor utama per kompetisi di halaman kompetisi, scoreboard, dan file export.
- **Export lanjutan** (berbayar) — sheet Performa Peserta dan Analisis Soal, plus rekap semua kompetisi tim. Export admin selalu memuat sheet ini.

### Diubah

- Statistik match di `/leaderboard` hanya menghitung kompetisi platform, karena hasil kompetisi tim diisi oleh ketua timnya sendiri.
- Hasil match divalidasi dengan Zod, dan pemenang wajib salah satu peserta match itu.

### Keamanan

- **Injeksi HTML di email undangan** — nama kompetisi dan nama pengundang kini di-escape (`lib/email.ts`), karena nama kompetisi bisa diisi ketua tim, bukan hanya admin.
- Data peserta di halaman kompetisi, scoreboard, klasemen, dan hasil match dibatasi ke id, nama, dan avatar lewat `select` eksplisit di `lib/publicParticipant.ts`.

---

## [1.3.0] — 2026-12-12

### Ditambahkan

- **Gamifikasi — XP & Streak** (Fase 8.1, slice 1) — model `UserXp`/`XpLog`/`Streak`; XP diberikan saat jawaban benar dan saat kuis multiplayer selesai (`pages/api/socket.ts`), ditampilkan realtime di banner jawaban; streak harian dihitung berbasis tanggal WIB (`lib/streak.ts`) supaya tidak salah geser untuk user yang main larut malam; reminder push sebelum streak hilang lewat cron endpoint baru `pages/api/cron/streak-reminder.ts` (Vercel Cron, terproteksi `CRON_SECRET`); komponen `XpBar`/`StreakIndicator` tampil di `/profile`.
- **Gamifikasi — Liga Mingguan, Achievement & Streak Wager** (Fase 8.1, slice 2) — model `Achievement`/`UserAchievement` dan `WeeklyLeague`/`WeeklyLeagueEntry` (tier `LeagueTier`, dikunci ke entri pertama user di minggu berjalan supaya tidak berpindah liga di tengah minggu); cohort otomatis berdasarkan band XP (`lib/league.ts`); "streak wager" opsional (`pages/api/gamification/streak-wager.ts`, resolusi di `lib/streak.ts`, refund 2x XP saat menang); komponen `LeagueTable`/`AchievementGrid` di `/profile` dan `/leaderboard`; cron mingguan `pages/api/cron/league-finalize.ts` memfinalisasi ranking & broadcast hasil (notifikasi + push + Socket.io).
- **AI & Personalisasi Lanjutan** (Fase 8.2) — client DeepSeek direfactor jadi reusable di `lib/ai.ts`; hint otomatis AI setelah jawaban salah (solo & duel, sebelum kunci jawaban ditampilkan); rekomendasi latihan personal rule-based dari agregasi `QuestionAnswer` (`lib/recommendations.ts`, tanpa panggilan AI); ringkasan performa mingguan AI-generated dikirim via cron `pages/api/cron/weekly-ai-summary.ts`. Semua fitur AI bersifat **opt-in** lewat toggle tunggal `User.aiInsightsEnabled` (`AiInsightsToggle` di `/profile`, endpoint `pages/api/users/ai-insights.ts`) — tidak mengubah default privasi user.
- **Mode Gameplay Asinkron — Solo & Duel 1v1** (Fase 8.5) — kuis solo/self-paced dan duel asinkron 1v1 (giliran bergantian, didorong via push notification) tanpa perlu room Socket.io/lawan online bersamaan; model baru `QuizAttempt`/`QuizAttemptAnswer`/`Duel`; UI baru `app/solo/**` dan `app/duel/**` (komponen `SoloRunner` dipakai bersama); logika soal/shuffle/grading dan alur "kuis selesai" (skor, XP, streak) diekstrak ke `lib/quizEngine.ts`/`lib/quizCompletion.ts` supaya konsisten dengan mode live yang sudah ada. Terintegrasi penuh ke sistem XP/streak Fase 8.1.
- **Sekolah Fase 1 — Lomba Antar Kelas**: model `School` dan `Kelas` (julukan/`nickname` terpisah dari nama resmi), CRUD admin lengkap dengan panel "Kelola Siswa" (assign/unassign roster real-time), dan pembuatan tim otomatis dari roster kelas saat admin membuat kompetisi tipe Tim (`pages/api/teams/create.ts`, checklist kelas di `NewCompetitionForm`). 35 test baru.
- **Sekolah Fase 2 Milestone 1 — Ujian Async Individual**: mesin ujian/asesmen (pretest, posttest, ujian harian, ujian akhir semester) yang berjalan async per siswa dalam jendela waktu yang ditentukan admin — terpisah dari mesin kuis real-time Socket.io yang ada (lihat catatan Milestone 2 di `ROADMAP.md`). Mencakup model `Assessment`/`AssessmentKelas`/`AssessmentQuestion`/`AssessmentAttempt`/`AssessmentAnswer`/`AntiCheatEvent`, enforcement waktu di server (bukan hanya timer kosmetik di client), anti-cheat (deteksi tab-switch/blur, blokir copy-paste, log event untuk direview guru), admin builder ujian (picker soal, target kelas, publish, rekap nilai, ekspor Excel), dan halaman pengerjaan ujian untuk siswa dengan autosave. 4 file test baru (231 test lulus total). Ekspor PDF dan grading soal Isian Singkat sengaja ditunda — lihat `ROADMAP.md`.
- **Sekolah Fase 2 Milestone 2 Slice B — Sesi Ujian Live**: guru bisa menjalankan sebuah `Assessment` sebagai sesi live (host-paced, mirip kuis live biasa) alih-alih cuma async — reuse penuh mesin Socket.io Slice A, nol migrasi Prisma baru. Admin jadi host lewat `join-spectator` (role `ADMIN` divalidasi dari JWT), siswa join lewat `join-room` yang sudah ada; hasil per-siswa jadi permanen lewat `AssessmentAttempt`/`AssessmentAnswer` M1, dinilai lewat `gradeAndFinalizeAttempt` M1 apa adanya (`lib/assessment.ts`) sehingga rekap/export Excel admin yang sudah ada otomatis bekerja untuk sesi live juga. Skor & benar/salah disembunyikan dari siswa selama sesi berjalan (cuma host yang lihat progres real-time); XP/streak diberikan lewat `finishLiveAssessmentAttempt` baru (sengaja tanpa `QuizResult`, beda dari kuis biasa). Anti-cheat reuse capture logic M1 lewat hook baru `hooks/useAntiCheatCapture.ts` (diekstrak dari `AttemptRunner.tsx`) + endpoint event M1 yang sudah ada — nol perubahan backend anti-cheat. UI baru: `/admin/assessments/[id]/live`, `/assessments/[id]/live`.
- **Panduan admin Bank Soal** (`docs/Panduan-Admin-Bank-Soal.docx`) — alur tambah soal manual, generate soal dengan AI, dan impor massal via Excel, termasuk tabel format kolom impor dan daftar pesan error yang mungkin muncul.
- **Skrip seed data** (`prisma/seed.ts`, `npx prisma db seed`) — mengisi ~120 user, 27 tim, 15 kategori, 240 soal, 15 paket kuis, dan 36 kompetisi (lengkap dengan registrasi, bracket/round-robin, standing, chat, undangan, notifikasi, follow, activity feed, quiz result) untuk simulasi & pengujian fitur; konten soal/deskripsi pakai template Bahasa Indonesia terlokalisasi. Dev dependency baru: `tsx`, `@faker-js/faker`.
- **Discovery kuis publik** (Fase 8.3, #51) — library kuis komunitas sebagai motor pertumbuhan; migrasi `add_quiz_discovery`.

### Diubah

- **Audit UI menyeluruh** (39 route) — navbar (`components/Navbar.tsx`) kini collapse ke menu hamburger di bawah breakpoint `md` (sebelumnya overflow di layar HP tanpa cara menjangkau item di luar layar); sistem warna badge status disatukan lewat `lib/badges.ts` (`STATUS_TONE`) + `components/StatusBadge.tsx`, menggantikan ~20 `Record<status, colorClass>` lokal yang sudah saling drift; emoji mentah untuk ikon UI persisten diganti SVG (`components/icons.tsx`, `components/EmojiIcon.tsx`); `CompetitionCard` dipakai ulang di `/competitions` (sebelumnya hand-roll versi polos sendiri); `NavbarWrapper` dapat varian `wide` (`max-w-6xl`) untuk halaman tabel padat (leaderboard, list admin); tabel admin dibungkus `overflow-x-auto`; medali peringkat 1-3 di leaderboard; empty state untuk chart match kosong. Konvensi (radius scale, badge/icon/container) didokumentasikan di `CLAUDE.md` bagian "Pola UI".
- **Next.js 14 → 16 dan ESLint 8 → 9** (#55).
- **Node.js 22** dipakai di CI dan Vercel (#50); `engines` mewajibkan Node ≥ 22.12.
- **Prompt push dan install PWA** ditunda sampai momen yang bernilai bagi pengguna, dan toggle push permanen disambungkan (#44).
- **Ekspor Excel**: `xlsx` 0.18.5 diganti SheetJS 0.20.3 dari folder `vendor` untuk menutup kerentanan (#68).
- **`@sentry/nextjs` naik ke v11** (#71).

### Diperbaiki

- **Lost update di room kuis live** (`lib/roomStore.ts`, `lib/socketQuizHandlers.ts`) — `updateRoom` memakai read-modify-write yang tidak atomik: 30 join bersamaan hanya menyisakan 1 pemain. Sekarang update memakai compare-and-set lewat script Lua (token revisi di `room:<id>:rev`, retry dengan jitter), room format lama tetap terbaca. `join-room`, `join-spectator`, dan `disconnect` menulis pada data terbaru, dan room kosong dihapus hanya kalau masih kosong saat itu juga. Ditambah test unit `tests/unit/roomStore.test.ts` dan test join bersamaan di `socketQuizEngine.test.ts`.
- **Rate limit** tidak lagi melempar error saat env Upstash Redis belum dikonfigurasi — fallback ke `success: true` agar dev lokal tanpa Redis tidak terhambat.
- **Avatar eksternal 500 di `/leaderboard`** — `next.config.js` belum punya `images.remotePatterns` sama sekali; ditambahkan whitelist `res.cloudinary.com` (produksi) dan `api.dicebear.com` (avatar seed dev), lalu menyusul `lh3.googleusercontent.com` dan `platform-lookaside.fbsbx.com` (avatar OAuth Google/Facebook yang tadinya belum terdaftar dan melempar error saat render foto profil di Leaderboard).
- **Test rate-limit** kini men-set env Upstash di `tests/setup.ts` agar `rateLimit.test.ts` menguji jalur rate-limiting asli (di-mock lewat `@/lib/redis`), bukan diam-diam lewat jalur fallback di atas.
- **Login Google/Facebook gagal saat membuat akun baru** — `PrismaAdapter` bawaan menulis field standar NextAuth `image`/`emailVerified` saat `createUser`/`updateUser`, tapi model `User` di schema ini memakai `avatarUrl` dan tidak punya `emailVerified` sama sekali, menyebabkan error Prisma "Unknown argument `image`" pada setiap login OAuth pertama kali. `lib/auth.ts` kini membungkus adapter dan memetakan kedua method itu ke field yang sesuai.
- **Service worker aktif di dev** — `components/ServiceWorkerRegister.tsx` mendaftarkan `public/sw.js` bahkan di dev server, sehingga browser bisa terus menyajikan CSS/JS lama dari cache walau dev server sudah compile ulang (gejala: UI berubah tapi tanpa style, ukuran ikon SVG tidak terkontrol). Sekarang SW hanya register di production; di dev otomatis unregister + hapus cache lama saat mount. `CACHE_NAME` dinaikkan ke `v2` supaya user production yang sudah kadung nge-cache bundle lama ikut dapat cache bersih di deploy berikutnya.
- **Kuis live tidak pernah benar-benar bisa dimulai** (Sekolah Fase 2 M2 Slice A) — handler `start-quiz` di `pages/api/socket.ts` men-destructure `{ quizId, quizDbId }` dari argumen, padahal client selalu emit `quizId` sebagai string polos sejak fitur turnamen kuis dibuat; destructuring object dari string primitif selalu menghasilkan `undefined`, membuat tombol "Mulai Kuis!" diam-diam tidak berefek apa pun (standalone maupun turnamen). Sekaligus diperbaiki: resolusi `Quiz.id` asli untuk room turnamen (sebelumnya salah pakai `Match.id`), host-authority server-side (`start-quiz`/`next-question` kini divalidasi siapa host-nya, dengan handoff otomatis saat host disconnect), dan server-side timer enforcement (jawaban telat ditolak, auto-advance kalau host tidak mengklik apa pun). Logika Socket.io diekstrak dari `pages/api/socket.ts` ke `lib/socketQuizHandlers.ts` (pola sama seperti `lib/quizEngine.ts`) supaya bisa ditest dengan `http` server + `socket.io-client` asli. Lihat `ROADMAP.md` (Sekolah Fase 2 M2 Slice A) untuk detail & catatan race condition `roomStore.updateRoom` yang ditemukan sekaligus tapi belum diperbaiki penuh.
- **`socket.data.userId` selalu `null` untuk semua user login di kuis live** (Sekolah Fase 2 M2 Slice B) — `io.use` middleware Socket.io manggil `getToken({req: socket.request, ...})`, tapi `socket.request` adalah raw `http.IncomingMessage` (di luar request pipeline Next.js) yang tidak pernah punya `req.cookies`; next-auth v4's `SessionStore` cuma baca `req.cookies`, tidak pernah fallback parsing header `Cookie` mentah. Bug ini ada sejak fitur live pertama kali dibuat, silent karena guest name-based play tetap terasa jalan normal — cuma fitur yang bergantung userId terverifikasi (`QuestionAnswer.userId`, `awardXp` per jawaban, notifikasi `join-user`) yang diam-diam tidak pernah jalan untuk user yang login. Diperbaiki dengan parsing manual header `Cookie` di `lib/socketQuizHandlers.ts` sebelum dipanggilkan ke `getToken`.

### Infrastruktur

- **Audit keamanan CI kembali hijau** — gerbang `npm run audit` gagal sejak 10 Sep 2026 karena advisory high baru di dependensi transitif yang belum di-allowlist. Perbaikan tanpa major bump: `nodemailer` 9 → 10 (`lib/email.ts` hanya memakai `createTransport`/`sendMail`, sudah diuji dengan `jsonTransport`), `eslint-config-next` 13.4.10 → 14.2.35 (sejajar dengan `next`), `lint-staged` 15 → 16 (versi 17 butuh Node ≥22.22, sementara CI memakai Node 20), serta `overrides` di `package.json` untuk `deepmerge-ts` (^8), `mysql2` (^3.24.5), dan `glob` di bawah `@next/eslint-plugin-next` (^10.5.0). Sisa temuan (`next` critical, `postcss`, `xlsx`) tetap di allowlist `audit-ci.jsonc` dengan alasan tercatat.
- Patch dependency dengan kerentanan keamanan: `next-auth` 4.24.14 → 4.24.15 (kritis: bypass validasi OAuth state/PKCE cookie, homoglyph pada normalisasi email), serta patch minor `socket.io`/`socket.io-client`, `prisma`/`@prisma/client`/`@prisma/adapter-pg`, `pg`, `nodemailer`. `npm audit fix` penuh sengaja tidak dijalankan — akan membump `@opentelemetry/*` ke versi yang merusak `@sentry/node-core`; `xlsx` dan `next` tetap di versi lama karena fix hanya tersedia via major bump yang berbenturan dengan keputusan Pages Router.
- **Build Vercel**: `prisma generate` dijalankan sebelum `next build` (#61).
- **Kerentanan dependensi** ditambal agar `audit-ci` hijau lagi (#57, #70).
- **Pemindaian rahasia dengan gitleaks** di hook pre-commit dan gate lokal (#59, #69), serta skrip gate lokal `scripts/ci-local.ps1` (#60).
- **Workflow GitHub Actions dibuat manual** (`workflow_dispatch`) agar kuota gratis tidak terpakai otomatis (#73).
- **Dependabot**: grup dev-tooling dibatasi ke minor dan patch (#36); versi mayor vitest diabaikan (#43).

### Dokumentasi

- README didokumentasikan kredensial default skrip seed (`admin@test.com` / `Password123!`), yang sebelumnya hanya ada di source dan console log saat script jalan.
- `CLAUDE.md`: `/security-review` wajib untuk perubahan auth, admin, dan undangan (#56). README dan contoh `.env` diperbarui (#74, #75).

---

## [1.2.0] — 2026-07-29

### Ditambahkan

- **Halaman detail kompetisi admin** — `/admin/competitions/[id]` menampilkan peserta, match per babak/ronde, klasemen Round Robin, dan info paket kuis; tabel daftar kompetisi dapat diklik langsung ke halaman ini.
- **Jadwal match** — field `scheduledAt` pada model `Match`; admin dapat mengatur tanggal & jam per match, notifikasi `MATCH_SCHEDULED` otomatis terkirim ke kedua pihak.
- **Koreksi hasil match** — admin dapat override skor match yang sudah `FINISHED` (force override); standing Round Robin dibalik dulu sebelum skor baru diterapkan agar klasemen tetap konsisten, notifikasi dikirim ulang dengan prefix `[Koreksi]`.
- **Broadcast pengumuman** — admin dapat mengirim notifikasi massal ke seluruh peserta kompetisi (user & anggota tim), tampil sebagai banner real-time via Socket.io di halaman kompetisi.
- **Export XLSX kompetisi** — unduh workbook 4 sheet (info kompetisi, daftar peserta, hasil match, klasemen) dari halaman detail admin.
- **Live scoreboard** — halaman `/competitions/[id]/scoreboard` full screen dark mode untuk proyektor/venue, update real-time via Socket.io, banner pengumuman, highlight babak aktif.
- **Statistik performa soal** — model `QuestionAnswer` mencatat setiap jawaban (isCorrect, timeSpent, competitionId); counter `timesAnswered`/`timesCorrect` di `Question`; endpoint `GET /api/admin/questions/[id]/stats` (accuracy rate, rata-rata waktu jawab, tren bulanan); panel statistik dan badge akurasi di halaman edit soal & quiz editor.
- **Mode spectator kuis real-time** — penonton dapat bergabung ke sesi kuis tanpa ikut bermain lewat halaman `/quiz/[quizId]/spectate`; host mendapat link berbagi dan counter penonton live.
- **Generate soal otomatis dengan AI** — admin dapat men-generate soal berdasarkan topik, kategori, tipe, dan tingkat kesulitan; hasil dapat direview/diedit sebelum disimpan ke bank soal (via DeepSeek API).
- **Mobile PWA** — manifest, ikon, service worker dengan cache-first aset dan fallback offline (`/offline`).
- **Notifikasi push web** — Web Push API berbasis VAPID; model `PushSubscription`; toggle aktif/nonaktif di UI; notifikasi terkirim paralel lewat Socket.io dan push saat user offline.

### Diubah

- **OAuthIcons** — ikon Google & Facebook yang sebelumnya terduplikasi di halaman login/register diekstrak ke `components/OAuthIcons.tsx`.
- **Pesan error OAuth** login/register kini spesifik per kode error, bukan pesan generik.
- **Perhitungan waktu jawab kuis** kini dihitung dari `timeLimit` per soal untuk akurasi yang lebih tepat.
- Provider AI generate soal direfactor dari Anthropic SDK ke **DeepSeek API** (fetch langsung, tanpa dependency tambahan).

### Diperbaiki

- **Keamanan auth** — status banned user kini dicek ulang dari database setiap refresh token (bukan hanya saat sign-in pertama), sehingga ban dari admin berlaku segera.
- **Reset password admin** — password sementara kini digenerate dengan `crypto.randomBytes()` (CSPRNG), menggantikan `Math.random()` yang dapat diprediksi.
- **Validasi session Socket.io** — handshake kini memverifikasi JWT NextAuth.

### Infrastruktur

- Dev tooling: Husky pre-commit (lint-staged), commitlint (Conventional Commits), CI GitHub Actions (lint → type-check → security audit → test), Dependabot mingguan, issue & PR template.
- Coverage threshold di `vitest.config.ts` (lines/functions/statements 50%, branches 40%).
- Integration test baru: lifecycle kompetisi (`start`, `finish`), hasil match, import XLSX, dan undangan peserta.
- Tiga subagent Claude Code (`api-dev`, `frontend-dev`, `db-admin`) ditambahkan untuk mempercepat pengembangan.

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
