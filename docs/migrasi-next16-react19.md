# Rencana migrasi Next 16 + React 19

Dokumen penilaian untuk item 11 di `docs/follow-up-7-oktober-2026.md` (Prioritas 4). Tujuan: menutup advisory **critical** `next` 14.2.35 (T7) dan membuka jalan untuk React 19. Ini dokumen perencanaan — **belum ada kode yang diubah**.

## 1. Versi saat ini vs target

| Paket                  | Sekarang       | Target                          | Catatan                                                                               |
| ---------------------- | -------------- | ------------------------------- | ------------------------------------------------------------------------------------- |
| `next`                 | `^14.2.35`     | `^16.x`                         | Lompat dua major (14→15→16) sekaligus — lihat §2                                      |
| `react` / `react-dom`  | `18.2.0`       | `^19.x`                         | Next 16 masih menerima React 18, jadi dua langkah ini **bisa dipisah**                |
| `eslint`               | `8.48.0`       | `^9.x` atau `^10.x`             | Wajib naik — `eslint-config-next@16` mensyaratkan `eslint >=9.0.0`                    |
| `eslint-config-next`   | `^14.2.35`     | `^16.x`                         | Ikut versi `next`                                                                     |
| `typescript`           | `^5.9.3`       | tidak wajib naik                | `eslint-config-next@16` hanya minta `typescript >=3.3.1`                              |
| `next-auth`            | `^4.24.15`     | tidak perlu naik                | Sudah mendukung `next ^16` dan `react ^19` di peer dependency-nya — **bukan blocker** |
| `@sentry/nextjs`       | `^10.55.0`     | perlu dicek ulang saat eksekusi | Cukup baru; kompatibilitas Next 16 belum diverifikasi langsung                        |
| `@typescript-eslint/*` | `^8.61`–`8.71` | tidak wajib naik untuk ESLint 9 | Boleh naik ke v9 kalau ikut sekalian                                                  |
| `vitest`               | `^4.1.7`       | di luar scope ini               | Item terpisah (lihat T8/item 12), tidak terkait Next/React                            |

Cek versi dan peer dependency di atas dilakukan lewat `npm view` pada 11 Okt 2026 — verifikasi ulang sebelum eksekusi karena rilis baru bisa muncul.

## 2. Breaking changes yang relevan untuk codebase ini

### 2.1 `params` dan `searchParams` jadi `Promise` (Next 15+) — **dampak terbesar**

Next 15 mengubah `params`/`searchParams` di Server Component dan Route Handler dari objek sinkron menjadi `Promise`. Next 16 tidak lagi punya mode kompatibel sinkron.

**Koreksi (11 Okt 2026):** audit awal di dokumen ini salah menyebut "21 file" — angka itu dari jumlah file yang sekadar mengandung teks `params:` (termasuk false positive seperti parameter lokal biasa di `app/admin/users/UserTable.tsx` yang tidak ada hubungannya dengan route params Next.js), bukan dari pengecekan pola per file. Setelah dicek ulang satu per satu: tepat **9 file** `app/**/page.tsx` masih memakai pola sinkron lama, dan **10 file** lain (`app/solo/[quizId]/page.tsx`, seluruh `app/assessments/**`, `app/admin/assessments/**`, `app/duel/[duelId]/**`) **sudah** memakai `params: Promise<...>` + `await params` — kemungkinan ditulis belakangan dengan gaya forward-compatible, dan tetap berfungsi normal di Next 14 karena `await` pada nilai non-Promise cuma resolve lewat microtask tanpa efek lain.

9 file yang masih perlu dimigrasi:

- `app/admin/competitions/[id]/edit/page.tsx`
- `app/admin/competitions/[id]/page.tsx`
- `app/admin/competitions/[id]/paket-soal/page.tsx`
- `app/admin/questions/[id]/edit/page.tsx`
- `app/admin/quizzes/[id]/edit/page.tsx`
- `app/admin/quizzes/[id]/preview/page.tsx`
- `app/competitions/[id]/page.tsx`
- `app/competitions/[id]/scoreboard/page.tsx`
- `app/invite/[token]/page.tsx`

Contoh pola lama (`app/competitions/[id]/page.tsx:22`):

```ts
export default async function CompetitionDetailPage({ params }: { params: { id: string } }) {
```

Harus jadi:

```ts
export default async function CompetitionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
```

4 file lain memakai `searchParams` dengan pola yang sama dan butuh perubahan serupa. Ini **codemod-friendly** — `next/codemod` menyediakan `next-async-request-api` untuk migrasi otomatis sebagian besar kasus, tapi hasilnya wajib direview manual (terutama file yang mendestructure `params` langsung di parameter, bukan lewat variabel).

### 2.2 Dampak ke Pages API / Socket.io — **risiko rendah**

- `pages/api/socket.ts` adalah API route Pages Router standar (bukan custom `server.js`), pakai `res.socket.server.io` untuk menyimpan instance Socket.io lintas request. Next tetap mendukung Pages Router API routes penuh di Next 15 dan 16 — tidak ada rencana penghapusan.
- Perubahan default caching Route Handler (GET tidak lagi di-cache secara default) di Next 15 **tidak berlaku** ke sini karena seluruh API ada di Pages Router, bukan App Router Route Handler (`app/api/**/route.ts`).
- Tidak ditemukan pemakaian `getServerSideProps`/`getStaticProps`/`next/head` di `pages/` — konsisten dengan keputusan router hybrid di `CLAUDE.md`, jadi tidak ada migrasi Pages-Router-UI yang perlu dikerjakan.
- **Kesimpulan:** bagian Socket.io/API praktis tidak kena breaking change langsung dari Next 15/16. Tetap perlu smoke test end-to-end (lihat §4) karena perubahan di App Router (params) bisa membuat halaman yang memicu koneksi socket gagal render kalau migrasi params salah.

### 2.3 ESLint 8 → 9/10 (flat config)

- `eslint-config-next@16` mensyaratkan peer `eslint >=9.0.0`. ESLint 9 mewajibkan **flat config** (`eslint.config.js`/`.mjs`) — format `.eslintrc.json` yang dipakai sekarang (`next/core-web-vitals` + `plugin:@typescript-eslint/recommended` + `overrides`) tidak dibaca lagi secara native.
- Migrasi: `eslint-config-next` punya helper flat config (`eslint-config-next/flat` atau setara, cek changelog versi target saat eksekusi). Tiga aturan custom di `.eslintrc.json` (`no-explicit-any: error`, `no-unused-vars` dengan `argsIgnorePattern`, `consistent-type-imports`, `no-console`, `prefer-const`) dan satu `overrides` block (`prisma/seed.ts`) harus dipindah ke sintaks flat config (`files: [...]` per blok, bukan top-level `overrides`).
- Node version: ESLint 9 butuh Node `^18.18 || ^20.9 || >=21.1`; ESLint 10 butuh `^20.19 || ^22.13 || >=24`. CI memakai `node-version: 20` (resolve ke Node 20 terbaru) — kompatibel dengan keduanya **asalkan** runner `actions/setup-node` menyediakan Node ≥20.19 untuk opsi ESLint 10 (cek log CI saat eksekusi; kalau tidak terpenuhi, pilih ESLint 9 dulu).

### 2.4 React 19

- `react-dom` 19 menghapus beberapa API lama (`ReactDOM.render`, `findDOMNode`, dll.) — codebase ini sudah 100% App Router + Server/Client Component (`'use client'` di 50 file), tidak ditemukan pemakaian API legacy tersebut.
- `next-auth@4.24.15` (versi yang sudah terpasang) sudah mencantumkan `react ^17 || ^18 || ^19` di peer dependency — **tidak perlu upgrade next-auth** untuk kompatibilitas React 19.
- Karena Next 16 masih menerima `react ^18.2.0` di peer dependency-nya, **upgrade Next dan upgrade React bisa dipisah jadi dua PR**: dulukan Next 14→16 (dengan React 18 tetap terpasang), baru React 18→19 setelah Next 16 stabil. Ini mengecilkan blast radius per PR dan mempermudah bisect kalau ada regresi.

### 2.5 Dependensi lain yang ikut terbuka

Dari T8/`.github/dependabot.yml`, major yang sengaja ditunda dan terkait langsung ke migrasi ini:

- `eslint` 10, `eslint-config-next` 16 — dibahas di atas.
- `@types/node` 26 — ikut kalau Node di CI dinaikkan (lihat item 10, keputusan Node terpisah dari migrasi ini).
- `husky` 9, `lint-staged` 17 — tidak terkait Next/React, bisa dikerjakan independen (sudah diignore Dependabot, bisa dibuka kapan saja).
- `typescript` 7 — opsional, tidak diwajibkan oleh `eslint-config-next@16`.

## 3. Risiko dan hal yang **tidak** bisa diverifikasi dari sini

- **Build Vercel.** T1 mencatat deploy `master` sudah gagal sejak sebelum migrasi ini direncanakan, dan item 1–3 Prioritas 1 di-skip atas keputusan Anda. Migrasi Next 16 **tidak boleh dianggap sebagai perbaikan T1** — kedua masalah independen, dan migrasi ini sebaiknya diverifikasi di preview deployment, bukan asumsi bahwa Vercel akan otomatis membaik.
- **`@sentry/nextjs` dengan Next 16.** Versi yang terpasang (`^10.55.0`) relatif baru, tapi kompatibilitasnya dengan Next 16 secara spesifik belum saya verifikasi (butuh build sungguhan, bukan sekadar baca `peerDependencies`, karena integrasi Sentry banyak bergantung pada internal build Next).
- **73 pemanggilan `fetch()`** di `lib`/`app` belum diaudit satu per satu untuk perubahan default cache Next 15 (`force-cache` → `no-store` untuk `fetch` di Server Component). Sebagian besar kemungkinan adalah panggilan dari Client Component ke `/api/*` sendiri (tidak terdampak), tapi ini perlu disisir saat eksekusi, bukan diasumsikan aman dari dokumen ini.
- **Audit keamanan (T7).** Menaikkan ke Next 16 menutup advisory critical yang tercatat di `audit-ci.jsonc` — tapi perlu dijalankan ulang `npm audit`/`audit-ci` setelah upgrade untuk konfirmasi, dan entri `audit-ci.jsonc` untuk `next`/`postcss` perlu dihapus begitu advisory itu benar-benar tertutup.

## 4. Urutan eksekusi yang disarankan

Sengaja dipecah jadi PR-PR kecil agar gagal di satu titik tidak memblokir semua:

1. **Next 14 → 15**, React tetap 18. Jalankan `npx @next/codemod@latest next-async-request-api .` untuk migrasi `params`/`searchParams`, review manual, pastikan `npm run build` + `npm test` + `npm run type-check` lulus.
2. **Next 15 → 16**, React tetap 18. Cek breaking changes tambahan di changelog 16.x saat itu (belum ada di codebase ini yang teridentifikasi berisiko dari audit sekarang).
3. **ESLint 8 → 9 (atau 10, sesuai hasil cek Node di CI) + `eslint-config-next` ke versi yang cocok.** Tulis `eslint.config.js` flat config yang menerjemahkan isi `.eslintrc.json` saat ini satu-per-satu, verifikasi jumlah warning/error tidak berubah dari baseline (0, hasil item 14) sebelum dan sesudah.
4. **React 18 → 19**, terpisah dari langkah 1–3. Audit cepat untuk API React legacy (sudah nihil per §2.4) lalu jalankan full test suite.
5. Setelah semua langkah hijau di CI: jalankan smoke test manual di preview deployment untuk halaman yang memicu Socket.io (`/quiz/[quizId]`, `/quiz/[quizId]/spectate`) — bukan karena kode socket-nya berubah, tapi karena ini jalur yang paling bergantung pada App Router params yang baru saja dimigrasi.
6. Hapus entri `next`/`postcss` dari `audit-ci.jsonc` setelah audit ulang mengonfirmasi advisory tertutup.

Setiap langkah = commit/PR terpisah dengan CI hijau sebelum lanjut ke langkah berikutnya, bukan satu PR raksasa.
