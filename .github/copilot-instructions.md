# Copilot Instructions — Adu Pintar

## Project
Platform kuis multiplayer real-time dan kompetisi. Next.js 13 (Pages Router) + TypeScript strict + Prisma + Socket.io.

## Konvensi yang Harus Diikuti

### Import
Gunakan path alias, bukan relative path panjang:
- `@/components/...` bukan `../../components/...`
- `@/lib/prisma` bukan `../../lib/prisma`
- `@/types` bukan `../../types`

### TypeScript
- Tidak boleh menggunakan `any` — gunakan tipe yang tepat atau `unknown`
- Gunakan `type` import untuk tipe: `import type { ... }`
- Selalu definisikan return type untuk fungsi API handler

### API Routes
- Selalu cek method HTTP di awal (`if (req.method !== 'POST')`)
- Validasi input akan menggunakan Zod (sedang ditambahkan di Fase 1)
- Auth: verifikasi JWT dari cookie `token` menggunakan `jsonwebtoken`
- Selalu kembalikan response dalam format `{ data }` atau `{ error }`

### Database
- Akses Prisma hanya lewat `import prisma from '@/lib/prisma'`
- Selalu gunakan try/catch untuk operasi database
- Gunakan `select` untuk membatasi field yang dikembalikan (jangan expose password)

### Pesan & Komentar
- Pesan error dan UI dalam Bahasa Indonesia
- Komentar kode dalam Bahasa Indonesia

### Roadmap
Project sedang di Fase 1. Prioritas: tambahkan Zod validasi, siapkan migrasi ke PostgreSQL, tambah Tailwind CSS.
