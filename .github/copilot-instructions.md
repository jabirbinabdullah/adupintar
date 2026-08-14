# Copilot Instructions — Adu Pintar

## Project

Platform kuis multiplayer real-time dan kompetisi tim/individu. Versi: v1.2.0.
Stack: Next.js 14 — App Router untuk seluruh UI, Pages Router khusus `/api/*` (Socket.io custom server butuh Pages API runtime) — + TypeScript strict + Prisma + PostgreSQL + Socket.io + NextAuth.js.

## Konvensi yang Harus Diikuti

### Import

Gunakan path alias, bukan relative path panjang:

- `@/components/...` bukan `../../components/...`
- `@/lib/prisma` bukan `../../lib/prisma`
- `@/types` bukan `../../types`

### TypeScript

- Tidak boleh menggunakan `any` — gunakan tipe yang tepat atau `unknown`
- Gunakan `import type { ... }` untuk tipe
- Return type fungsi API handler tidak wajib ditulis eksplisit (off di ESLint)

### API Routes

- Selalu cek method HTTP di awal (`if (req.method !== 'POST') return res.status(405).end()`)
- Validasi input dengan Zod — schema umum ada di `lib/schemas.ts`
- Auth: gunakan `getServerSession(req, res, authOptions)` dari `next-auth`
- Selalu kembalikan response dalam format `{ data }` atau `{ error: string }`
- Jangan expose field `password` dari Prisma — gunakan `select` yang eksplisit

### Database

- Akses Prisma hanya lewat `import prisma from '@/lib/prisma'`
- Selalu gunakan try/catch untuk operasi database
- Gunakan `select` untuk membatasi field yang dikembalikan

### Auth

- Di Server Component (`app/**/page.tsx`): `getServerSession(authOptions)` — tanpa `req`/`res`
- Di API route (`pages/api/**`): `getServerSession(req, res, authOptions)`
- `session.user.id` dan `session.user.role` selalu tersedia (diisi oleh JWT callback di `lib/auth.ts`)
- **Jangan** verifikasi JWT secara manual — semua auth lewat NextAuth
- **Jangan** gunakan `getServerSideProps` — itu pola Pages Router lama, sudah tidak dipakai untuk UI

### App Router (UI)

- Setiap `app/**/page.tsx` baru yang query Prisma wajib punya `loading.tsx` sejajar di direktori yang sama — tanpa itu Next.js memblokir klik navigasi sampai query selesai, bukan streaming fallback instan. Primitive skeleton ada di `components/skeletons/Skeleton.tsx`.

### Real-time

- State room Socket.io disimpan di Redis via `lib/roomStore.ts`
- Client menggunakan hook `useSocket` dari `@/hooks/useSocket`
- **Jangan** migrate Socket.io ke App Router — ada konflik dengan custom server

### Pesan & Komentar

- Pesan error dan UI dalam Bahasa Indonesia
- Komentar kode dalam Bahasa Indonesia
