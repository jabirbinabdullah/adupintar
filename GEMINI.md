# Project Instructions: Adu Pintar

Dokumen ini berisi aturan dasar, arsitektur, dan konvensi proyek untuk agen AI yang bekerja di repositori ini.

## Core Mandates

- **Bahasa:** Selalu gunakan Bahasa Indonesia untuk pesan error, UI, dan komentar kode.
- **Strict TypeScript:** Jangan gunakan `any`. Gunakan `import type` untuk tipe data.
- **Import:** Gunakan path alias `@/...`. Jangan gunakan relative path panjang.
- **Secrets:** Jangan pernah commit file `.env` atau mengekspos API key. Gunakan `.env.example` sebagai referensi.

## Arsitektur & Teknologi

- **Framework:** Next.js 14 (Pages Router untuk API & Socket.io, App Router untuk UI).
- **Database:** PostgreSQL via Prisma. Singleton instance ada di `@/lib/prisma`.
- **Real-time:** Socket.io dengan Redis adapter (`@/lib/roomStore.ts`).
- **Validasi:** Selalu gunakan Zod untuk validasi input API (schema di `@/lib/schemas.ts`).

## Alur Kerja Git

- **Branching:** Gunakan `main` untuk stable release, `develop` untuk integrasi fitur baru.
- **Commit Message:** Gunakan [Conventional Commits](https://www.conventionalcommits.org/). Contoh: `feat: tambah fitur kuis baru`, `fix: perbaiki bug chat`.
- **Pull Request:** Selalu jalankan `npm run lint`, `npm run type-check`, dan `npm test` sebelum membuat PR.

## Pengembangan API

- Cek HTTP method di awal handler.
- Gunakan `getServerSession(req, res, authOptions)` untuk autentikasi.
- Response format: `{ data }` untuk sukses, `{ error: string }` untuk error.
- Gunakan `select` pada Prisma query untuk menghindari kebocoran data (seperti password).

## Testing

- Gunakan Vitest.
- Mock database jika diperlukan menggunakan adapter yang ada di `tests/__mocks__`.
- File test diletakkan di folder `tests/`.
