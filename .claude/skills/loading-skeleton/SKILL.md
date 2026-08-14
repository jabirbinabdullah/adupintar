---
name: loading-skeleton
description: Scaffold loading.tsx untuk route App Router baru di Adu Pintar, menggunakan primitive di components/skeletons/Skeleton.tsx. Gunakan setiap kali membuat page.tsx baru di app/ yang query Prisma langsung, atau saat mengaudit route yang belum punya loading.tsx.
---

Setiap `app/**/page.tsx` di Adu Pintar adalah async Server Component yang query Prisma langsung saat render. Tanpa `loading.tsx` sejajar, Next.js memblokir klik navigasi sampai query selesai — halaman terasa freeze. Skill ini menjamin setiap route baru punya fallback instan.

## Kapan Dipakai

- Setelah `page.tsx` baru dibuat di `app/` dengan query Prisma (langsung atau lewat helper)
- Saat audit: cek route mana yang masih kurang `loading.tsx`

## Langkah 1 — Audit Route yang Belum Punya `loading.tsx`

```bash
comm -23 \
  <(find app -name "page.tsx" -exec dirname {} \; | sort) \
  <(find app -name "loading.tsx" -exec dirname {} \; | sort)
```

Untuk tiap direktori hasil audit, cek apakah `page.tsx`-nya memang query Prisma (`grep -l "prisma\." <dir>/page.tsx`). Kalau tidak query apa pun (misal halaman statis), `loading.tsx` tidak wajib.

## Langkah 2 — Pilih Primitive dari `components/skeletons/Skeleton.tsx`

| Primitive        | Dipakai untuk                                  |
| ---------------- | ---------------------------------------------- |
| `SkeletonHeader` | Judul + subjudul halaman (opsional `withBack`) |
| `SkeletonCards`  | Grid/list card (kompetisi, kuis, dst.)         |
| `SkeletonRows`   | List baris (leaderboard, notifikasi, feed)     |
| `SkeletonForm`   | Halaman form (edit profil, buat kompetisi)     |
| `SkeletonBlock`  | Building block custom — kombinasikan manual    |

Baca `page.tsx` yang bersangkutan untuk menentukan primitive mana yang paling mendekati bentuk konten aslinya (card grid vs list vs form vs campuran).

## Langkah 3 — Tulis `loading.tsx`

Cek dulu apakah halaman ini pakai layout wrapper (`NavbarWrapper` atau sejenis) dengan lihat `page.tsx`-nya — `loading.tsx` harus pakai wrapper yang sama supaya tidak ada layout shift.

```tsx
import NavbarWrapper from '@/components/NavbarWrapper'
import { SkeletonHeader, SkeletonCards } from '@/components/skeletons/Skeleton'

export default function Loading() {
  return (
    <NavbarWrapper>
      <SkeletonHeader />
      <SkeletonCards count={6} />
    </NavbarWrapper>
  )
}
```

Sesuaikan `count` dengan jumlah item tipikal yang di-render `page.tsx` (misal `take: 6` di query Prisma → `count={6}`).

## Langkah 4 — Verifikasi

```bash
npm run type-check
```

Tampilkan ke user: path `loading.tsx` yang dibuat/diperbarui dan primitive yang dipakai.

## Aturan

- `loading.tsx` tidak boleh fetch data apa pun — murni skeleton statis
- Jangan buat primitive skeleton baru kecuali bentuk kontennya benar-benar tidak tercakup oleh 5 primitive yang ada di `components/skeletons/Skeleton.tsx`
- Root `app/loading.tsx` sudah ada — jangan timpa kecuali diminta eksplisit
