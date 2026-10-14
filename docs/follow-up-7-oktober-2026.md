# Follow-up — 7 Oktober 2026

Dokumen ini merekam hasil sesi kerja 6–7 Oktober 2026: apa yang sudah dikerjakan, temuan yang perlu ditindaklanjuti, dan rekomendasi urutan pekerjaan berikutnya.

---

## 1. Rekap sesi

### Pull request yang di-merge (squash) ke `master`

| PR  | Isi                                                                                                                                                      |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #28 | Perbaikan gerbang audit CI: `nodemailer` 9→10, `eslint-config-next` 14.2.35, `lint-staged` 16, `overrides` (`deepmerge-ts`, `mysql2`, `glob`), CHANGELOG |
| #30 | Aturan `ignore` Dependabot untuk major React, `@commitlint`, `husky`, `lint-staged`, `eslint-config-next`                                                |
| #29 | Perbaikan lost update di room kuis live (`roomStore` compare-and-set via Lua, retry, `deleteRoomIfEmpty`)                                                |
| #34 | `updateOrCreateRoom`: join tidak lagi diam-diam gagal saat room baru dihapus                                                                             |
| #35 | Isolasi room per test pada `socketAssessmentLive`                                                                                                        |
| #20 | Bump `swr` 2.4.1 → 2.5.1                                                                                                                                 |
| #22 | Bump `@tailwindcss/postcss` 4.3.0 → 4.3.3                                                                                                                |
| #33 | Bump `@typescript-eslint/parser` 8.61 → 8.71 (pengganti #26)                                                                                             |
| #32 | Bump `node-mocks-http` 1.17.2 → 1.18.1                                                                                                                   |
| #36 | Grup dev-tooling Dependabot dibatasi ke minor dan patch                                                                                                  |
| #40 | Bump `pg` dan `@types/pg`                                                                                                                                |
| #41 | Bump `cloudinary` 2.10.0 → 2.11.0                                                                                                                        |
| #37 | Bump grup dev-tooling (prettier 3.8.4 → 3.9.9) + format ulang 5 file                                                                                     |
| #39 | Bump `@testing-library/jest-dom` 6.9.1 → 7.0.1                                                                                                           |

### Pull request yang ditutup tanpa merge

- **#21** (react 19): tidak kompatibel dengan `next` 14 (peer `react` ^18.2). Ditunda sampai migrasi Next 16.
- **#27** (grup dev-tooling dengan `@commitlint` 21): butuh Node ≥22.12, CI memakai Node 20. Digantikan oleh #36 + PR berikutnya.
- **#26** (`@typescript-eslint/parser` 8.69): ditutup Dependabot pada 14:47 UTC, sebelum merge dicoba. Penyebabnya tidak diketahui. Digantikan #33.
- **#31** (grup dev-tooling, 16 update): memuat major yang sengaja ditunda (`eslint-config-next` 16, `husky` 9, `lint-staged` 17, `typescript` 7, `vitest` 5, `eslint` 10, `@types/node` 26). Format check juga gagal.
- **#38** (`vitest` 4 → 5): type-check gagal karena tipe matcher `jest-dom`. Ditutup dengan `@dependabot ignore this major version`.

### Keadaan akhir (7 Okt 2026)

- PR terbuka: **tidak ada**.
- CI `master` hijau pada run terakhir (commit `0048f40`, #39).
- Branch lokal `master` di mesin ini sudah di-pull ke `0048f40`.

### Update 11 Okt 2026 — PR tambahan yang di-merge

Menindaklanjuti rekomendasi di bagian 3, lima PR lagi di-merge (squash) ke `master`, semuanya dengan `Lint, Type-check & Test` hijau (Vercel tetap gagal — T1, tidak berubah):

| PR  | Isi                                                                                                                | Item terkait  |
| --- | ------------------------------------------------------------------------------------------------------------------ | ------------- |
| #42 | Isolasi room per test + tunggu update milik sendiri di `join` (socket)                                             | 7, 8, 9       |
| #43 | `.gitattributes`, ignore `vitest` major di `dependabot.yml`, bersihkan 33 warning lint                             | 12, 14, 17    |
| #44 | PWA: tunda prompt push & install ke momen bernilai, sambungkan `PushNotificationToggle` permanen di profil         | 13 (Fase 8.6) |
| #51 | Discovery kuis publik (Fase 8.3): skema `QuizRating`/`Quiz.isPublic` dkk, halaman `/quiz/discover`, moderasi admin | 16            |
| #50 | Naikkan Node ke 22 di CI & Vercel, cabut ignore Dependabot yang terkunci Node 20                                   | 10            |

Branch `master` di mesin ini sekarang di `925b0b3`. PR terbuka: **tidak ada**. Dokumen penilaian baru `docs/migrasi-next16-react19.md` juga dibuat (item 11) — belum ada eksekusi kode untuk migrasi itu sendiri.

---

## 2. Temuan

### T1 — Deploy Vercel untuk `master` gagal (prioritas tertinggi)

- Status Vercel untuk commit `master` berstatus `failure` dengan pesan "Deployment has failed".
- Kegagalan sudah terjadi sejak sebelum sesi ini: commit `02ef916` (10 Sep 2026) dan semua commit sesudahnya.
- Akibatnya **produksi kemungkinan masih menjalankan kode lama**. Perubahan `nodemailer` 10, `roomStore`, dan perbaikan join kuis belum tentu sampai ke produksi.
- Log deploy belum bisa dibaca dari mesin ini. `npx vercel inspect` gagal di sisi npm lokal dengan error `ECOMPROMISED`.
- Deployment yang gagal: `dpl_A8JRwCwDEy1hrK2NZqdn6Yso8pwa`.
- **Status: tidak dikerjakan lebih lanjut atas keputusan Anda (7 Okt 2026). Akses Vercel di-skip.**
- **Temuan tambahan (7 Okt):**
  - Vercel berhasil di `e0bec9b` (13 Agu 2026) dan gagal di `8094231` (13 Agu 2026). Commit `8094231` hanya mengubah dokumentasi roadmap, jadi kegagalan ini kemungkinan bukan error build kode. Lebih mungkin ada perubahan di sisi Vercel (proyek, integrasi GitHub, environment variable, atau akun/plan) sekitar tanggal itu.
  - Commit dari akun mana pun gagal, termasuk commit Dependabot terbaru. Jadi author bukan satu-satunya penyebab.
  - Pada dua PR sebelumnya, Vercel pernah menandai "Deployment was blocked" (#29). Pesan itu tidak muncul lagi di commit terbaru.

### T2 — Identitas author commit tidak terverifikasi

- Identitas git lokal di mesin ini adalah `GitHub Copilot <copilot@github.com>`, bukan akun GitHub pemilik repo.
- Vercel menandai kegagalan "GitHub couldn't verify an account for the commit" pada PR yang berisi commit dengan identitas tersebut.
- Squash merge membuat commit baru di `master` atas nama akun yang melakukan merge, sehingga commit di `master` tidak membawa identitas itu. Commit lama di `master` sudah tercatat sebagai `GitHub Copilot`, dan itu mungkin relevan dengan T1. Ini belum diverifikasi.
- **Update 7 Okt:** identitas git lokal repo ini sudah diubah ke `jabirbinabdullah <kmhsn.stmikayani@gmail.com>` (konfigurasi lokal, tidak global). Commit uji dengan identitas ini tertaut ke akun GitHub `jabirbinabdullah`, tetapi deploy Vercel tetap gagal. Jadi identitas bukan penyebab tunggal. Branch uji sudah dihapus.

### T3 — Test socket flaky, dan `master` merah dua kali

- Setelah #29 dan #20 di-merge, CI `master` gagal di `socketAssessmentLive`. Kegagalan tidak muncul di CI PR.
- Penyebab yang ditemukan:
  - **Di produksi:** join bisa hilang diam-diam jika disconnect pemain terakhir menghapus room tepat saat join berjalan. Diperbaiki di #34.
  - **Di test:** room dengan id konstan dipakai bersama antar test, dan `afterEach` tidak menunggu handler disconnect selesai. Diperbaiki di #35.
- Pengukuran lokal setelah perbaikan: 0 dari 8 dan 0 dari 12 run gagal (sebelumnya sekitar 3 dari 4 untuk file yang sama).
- Masih ada risiko di tempat lain:
  - Helper `join` di `socketQuizEngine.test.ts` resolve sebelum handler selesai menulis ke store.
  - `socketQuizEngine.test.ts` masih memakai id room konstan di beberapa test.

### T4 — Verifikasi `roomStore` dan batasannya

- Skenario join bersamaan, pembuatan bersamaan, delete vs join, format lama, dan TTL lulus di tiga level:
  - Test unit dengan fake Redis.
  - Script Lua asli dijalankan lewat fengari: 16 dari 16 skenario lulus.
  - Redis 7 sungguhan lewat proxy REST yang kompatibel dengan Upstash (`hiett/serverless-redis-http`).
- **Belum diuji:** Upstash sendiri. Proxy bisa berbeda sedikit dari Upstash dalam perilaku tertentu.

### T5 — Fitur yang belum diuji end-to-end

- **Email undangan:** `nodemailer` 10 hanya diuji dengan `jsonTransport`. Belum pernah mengirim email SMTP sungguhan.
- **Sesi kuis live:** perubahan `roomStore` dan handler join belum diuji dengan dua browser di preview deployment.

### T6 — Dependensi yang butuh Node ≥22, sedangkan CI memakai Node 20

- `@testing-library/jest-dom` 7 (#39, sudah di-merge): engine `>=22`. CI tetap lulus, tapi ini peringatan `EBADENGINE`.
- `@commitlint/cli` 21 dan `lint-staged` 17: diabaikan di konfigurasi Dependabot.
- Keputusan terbuka: tetap di Node 20, atau naikkan Node di CI dan Vercel.

### T7 — Keamanan: advisory yang diterima dengan allowlist

- `next` 14.2.35: advisory **critical**. Hanya bisa ditutup dengan Next 16.
- `postcss`: transitif dari `next`, ikut Next 16.
- `xlsx`: advisory high, belum ada fix upstream. Dipakai hanya di endpoint admin.
- Ketiganya tercatat di `audit-ci.jsonc` dengan alasan.

### T8 — Dependabot

- Aturan `ignore` untuk `vitest` major hanya ada di sisi Dependabot (dari perintah `@dependabot ignore`), tidak ada di `.github/dependabot.yml`.
- Grup dev-tooling sekarang hanya minor dan patch (#36). Major diusulkan satu per satu.

### T9 — Catatan lingkungan Windows

- Git `autocrlf=true` mengubah file menjadi CRLF di mesin ini.
- `prettier --check` lokal menampilkan ratusan file salah format. Harus dijalankan dengan `--end-of-line auto`. CI berjalan di Linux dengan LF, jadi hasilnya berbeda.

### T10 — Catatan proses

- Sesi ini sempat menimpa edit `dependabot.yml` yang belum di-commit dengan `git checkout`. Sudah diterapkan ulang dan diverifikasi.
- Sempat mendorong branch remote yang identik dengan `master` karena commit gagal. Sudah diperbaiki dengan commit baru.
- Merge #29 dan #20 dilakukan dengan CI PR hijau, tapi kegagalan flaky baru muncul di `master`. Lebih aman menjalankan test socket beberapa kali sebelum merge perubahan yang menyentuh jalur real-time.
- Eksperimen "join berurutan" sempat disimpulkan keliru, karena perubahan kodenya belum diterapkan. Penyebab yang benar: test membaca store sebelum handler selesai.

---

## 3. Rekomendasi

### Prioritas 1 — sebelum apa pun lagi

1. ~~**Diagnosis deploy Vercel (T1).**~~ **Di-skip atas keputusan Anda (7 Okt 2026).** Deploy `master` tetap gagal, dan produksi kemungkinan belum menerima perubahan sejak 13 Agustus. Ini risiko yang diterima sampai ada keputusan untuk membuka kembali.
2. ~~**Perbaiki identitas git lokal (T2).**~~ **Sebagian dikerjakan (7 Okt 2026):** identitas lokal sudah diubah ke `jabirbinabdullah <kmhsn.stmikayani@gmail.com>`. Ini tidak memperbaiki deploy.
3. ~~**Setelah T1 selesai, verifikasi produksi.**~~ **Tertunda**, karena bergantung pada item 1.

> **Catatan:** item 1 sampai 3 adalah satu-satunya bagian yang tidak selesai dan sudah dicatat sebagai keputusan. Tetapi risikonya nyata: fitur yang sudah di-merge (perbaikan `nodemailer`, `roomStore`, join kuis) belum tentu berjalan di produksi.

### Prioritas 2 — verifikasi sebelum rollout ke sekolah

4. **Kirim satu email undangan sungguhan** dari preview deployment (T5).
5. **Jalankan satu sesi kuis live dengan dua browser** di preview (T5).
6. **Jalankan test Lua terhadap instance dev Upstash** (T4). Perlu kredensial dari Anda.

### Prioritas 3 — kesehatan test

7. ~~**Kuatkan helper `join` dan `afterEach`** di test socket: tunggu state final, dan tunggu handler disconnect selesai (T3).~~ **Sebagian dikerjakan (7 Okt 2026):** helper `join` sekarang menunggu `update-player-list` yang memuat socket-nya sendiri. `afterEach` belum diubah, karena isolasi room (item 8) sudah mencegah test saling mengganggu.
8. ~~**Ganti id room konstan di `socketQuizEngine.test.ts`** dengan id unik per test (T3).~~ **Dikerjakan (7 Okt 2026):** semua id room memakai `roomId()` yang menambahkan suffix acak per test.
9. Jalankan test socket beberapa kali di CI sebelum menganggap perubahan real-time stabil. **Lokal (7 Okt 2026):** 5 dari 5 run lulus (14/14 untuk dua file socket). **Update 11 Okt 2026:** perubahan sudah di-commit dan di-merge lewat PR #42, CI (`Lint, Type-check & Test`) hijau.

### Prioritas 4 — keputusan teknis

10. ~~**Putuskan Node untuk CI dan Vercel (T6).** Tetap di Node 20, atau naikkan ke Node 22.~~ **Diputuskan & dikerjakan (11 Okt 2026): naik ke Node 22.** `.github/workflows/ci.yml` (`node-version: 22`) dan `package.json` (`engines.node: ">=22.9.0"`, dibaca Vercel juga). Aturan ignore Dependabot untuk `@commitlint/*` dan `lint-staged` dicabut di `.github/dependabot.yml` karena keduanya murni terkunci oleh Node 20 — major-nya sekarang boleh diusulkan lagi. `husky` tetap diignore (alasannya beda: migrasi format hook, bukan Node).
11. ~~**Susun rencana migrasi Next 16 dan React 19 (T7).** Dokumen penilaian dulu, baru kode.~~ **Dikerjakan (11 Okt 2026):** lihat `docs/migrasi-next16-react19.md`. Ringkasan: dampak terbesar ada di **9 file** `app/**/page.tsx` yang masih mendestructure `params` secara sinkron (Next 15+ mengubahnya jadi `Promise`) — audit awal salah menyebut "21 file", dikoreksi di dokumen itu sendiri setelah dicek ulang satu per satu; Pages API/Socket.io risikonya rendah karena tetap didukung penuh dan tidak kena perubahan caching Route Handler App Router; `next-auth@4.24.15` yang sudah terpasang **bukan blocker** (peer dependency-nya sudah menerima `next ^16` dan `react ^19`); ESLint wajib naik ke 9/10 dengan flat config karena `eslint-config-next@16` minta `eslint >=9.0.0`. Belum ada kode yang diubah — ini masih dokumen, sesuai permintaan "dokumen dulu, baru kode".
12. ~~**Tambahkan aturan ignore `vitest` major di `dependabot.yml`** jika ingin tercatat di repo (T8).~~ **Dikerjakan (11 Okt 2026)** di branch `chore/dependabot-gitattributes-lint-cleanup`.

### Prioritas 5 — roadmap dan kebersihan

13. Fase 8.6 PWA (tiga item kecil, tanpa keputusan bisnis). ~~Dua item pertama (tunda izin push, prompt "add to home screen" di momen bernilai)~~ **Dikerjakan (11 Okt 2026):** `components/EngagementPrompt.tsx`, `hooks/useInstallPrompt.ts`, `components/InstallPromptCapture.tsx` — detail di `ROADMAP.md` bagian 8.6. Temuan saat eksplorasi: `PushNotificationToggle.tsx` (Fase 7.1) ternyata belum pernah di-render di mana pun sebelum ini — centang `[x]` lama di roadmap untuk komponen itu tidak akurat. **Ditindaklanjuti (11 Okt 2026):** togglenya sekarang dipasang permanen di `app/profile/page.tsx` (bagian "Notifikasi"), terpisah dari kemunculan kontekstualnya di `EngagementPrompt.tsx` — supaya user yang sudah melewatkan/menolak prompt kontekstual (atau mau mematikannya lagi nanti) tetap punya jalur untuk mengubah pilihan, bukan cuma lewat satu kesempatan di layar "selesai". Item ketiga Fase 8.6 (trigger evaluasi ulang strategi native) tetap terbuka — itu keputusan strategi, bukan kode.
14. ~~Bersihkan warning lint~~ **Dikerjakan (11 Okt 2026)** di branch `chore/dependabot-gitattributes-lint-cleanup`: 33 warning ESLint turun ke 0. Dua di antaranya ternyata bukan sekadar kosmetik — `app/quiz/[quizId]/page.tsx`/`spectate/page.tsx` punya closure stale yang bikin fallback durasi soal selalu 30 detik, dan `MatchLiveView.tsx` punya prop `onUpdated` yang tidak pernah dipanggil. Peringatan peer `eslint@8.48` **belum** bisa diselesaikan sendiri — terkunci ke migrasi Next 16 (item 11), karena `eslint-config-next` major butuh ESLint 9/10.
15. Sekolah M1: ekspor PDF rekap nilai dan grading `SHORT_ANSWER`. Perlu keputusan library dan alur koreksi guru.
16. ~~Fase 8.3 (discovery kuis publik).~~ **Dikerjakan (11 Okt 2026):** lihat `ROADMAP.md` bagian 8.3 untuk detail. **Catatan scope:** pembuatan kuis tetap admin-only — discovery ini untuk kuis yang sudah ada dan ditandai publik, bukan jalur submission konten user biasa (UGC penuh belum diputuskan). Fase 8.4 (monetisasi) menunggu keputusan bisnis.
17. ~~Atur `.gitattributes` atau konfigurasi Prettier untuk EOL agar pengecekan lokal di Windows tidak menghasilkan false positive (T9).~~ **Dikerjakan (11 Okt 2026)** di branch `chore/dependabot-gitattributes-lint-cleanup`: `* text=auto eol=lf`. Isi blob git tidak berubah (sudah LF), cuma checkout lokal yang kini konsisten. Working tree lama belum otomatis ter-refresh ke LF — beres sendiri saat clone ulang atau checkout bersih.

---

## 4. Catatan

- **Keputusan 7 Okt 2026:** perbaikan akses Vercel di-skip atas permintaan Anda. Tidak ada langkah Vercel lain yang dilakukan setelah keputusan ini.
- Dokumen ini belum di-commit. Berkas ini tidak dilacak git sampai Anda memutuskan untuk menambahkannya.
- Status CI dan Vercel di bagian 1 dan 2 adalah kondisi pada 7 Oktober 2026 pukul sekitar 01:30 UTC. Jalankan pengecekan ulang sebelum bertindak.
- Sesi 11 Oktober 2026 menindaklanjuti item 9, 10, 11, 12, 13, 14, 16, 17 (lihat "Update 11 Okt 2026" di bagian 1 dan tiap item di bagian 3). Vercel untuk `master` **masih** berstatus gagal pada tanggal ini — T1 tidak berubah, tidak disentuh lagi sesuai keputusan 7 Okt.
