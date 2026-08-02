---
name: prisma-migrate
description: Workflow aman Prisma migration untuk Adu Pintar (Neon PostgreSQL + Vercel). Validate schema, review keamanan perubahan, jalankan migrate dev lokal, dan berikan instruksi deploy ke Neon production. Gunakan setiap kali mengubah prisma/schema.prisma.
---

Jalankan Prisma migration untuk Adu Pintar dengan aman. Proyek ini deploy ke **Vercel + Neon** — kesalahan migration di production tidak bisa di-rollback secara mudah.

## Langkah 1 — Review Perubahan Schema

```bash
git diff prisma/schema.prisma
```

Tampilkan perubahan ke user dan identifikasi kategorinya:

**AMAN (lanjut tanpa konfirmasi):**

- Tambah model baru
- Tambah field nullable baru (`String?`, `Int?`)
- Tambah field NOT NULL dengan `@default()` yang valid
- Tambah `@index` atau `@@index`
- Tambah relasi baru

**PERLU KONFIRMASI sebelum lanjut:**

- Hapus field yang sudah ada (data hilang)
- Rename field (Prisma buat drop+add bukan rename — **data di kolom lama hilang**)
- Ubah tipe field yang tidak kompatibel (misal: `String` → `Int`)
- Tambah constraint `NOT NULL` tanpa `@default()` ke tabel yang sudah ada data

**STOP dan konsultasi ke user jika:**

- Hapus model seluruhnya
- Perubahan yang menyentuh tabel User, Competition, atau Quiz (data kritis)

## Langkah 2 — Validasi Schema

```bash
npx prisma validate
```

❌ Hentikan jika ada error validasi — perbaiki dulu sebelum lanjut.

## Langkah 3 — Preview SQL (tanpa eksekusi)

```bash
npx prisma migrate diff \
  --from-schema-datasource prisma/schema.prisma \
  --to-schema-datamodel prisma/schema.prisma \
  --script
```

Tampilkan SQL yang akan dijalankan ke user. Minta konfirmasi jika ada `DROP` atau `ALTER COLUMN`.

## Langkah 4 — Buat Migration Lokal

Tanyakan nama migration ke user jika belum ada. Format: `snake_case`, deskriptif.
Contoh: `add_notification_preferences`, `add_team_score_to_participant`, `make_quiz_description_optional`

```bash
npx prisma migrate dev --name <nama-migration>
```

Ini akan:

- Buat file di `prisma/migrations/<timestamp>_<nama>/migration.sql`
- Jalankan migration ke database lokal (jika DATABASE_URL mengarah ke lokal/dev)
- Generate ulang Prisma Client

## Langkah 5 — Generate Client

```bash
npx prisma generate
```

## Langkah 6 — Verifikasi

```bash
npx prisma migrate status
```

Semua migration harus berstatus `Applied`.

## Langkah 7 — Instruksi Deploy ke Production (Neon + Vercel)

Tampilkan langkah-langkah ini ke user:

```bash
# Commit migration file bersama perubahan schema dalam satu commit
git add prisma/schema.prisma prisma/migrations/
git commit -m "chore(db): <deskripsi perubahan schema>"

# Push ke branch — Vercel akan trigger build
git push origin <branch>
```

**Saat deploy ke production**, Vercel perlu menjalankan `prisma migrate deploy` (bukan `dev`).
Pastikan script build di `package.json` sudah termasuk:

```json
"build": "prisma generate && prisma migrate deploy && next build"
```

Atau migration bisa dijalankan manual via Neon Console jika perlu.

Cek `package.json` untuk konfirmasi:

```bash
grep -A2 '"build"' package.json
```

## Aturan

- **Jangan commit schema tanpa migration file** — Prisma Client dan database akan tidak sinkron
- **Jangan jalankan `migrate deploy` di lokal** — itu untuk production CI/CD only
- `migrate dev` otomatis generate Prisma Client — tidak perlu `prisma generate` manual setelahnya (kecuali gagal)
- Jika Neon DATABASE_URL belum set di `.env.local`, migration dev tidak akan jalan — cek dulu:
  ```bash
  grep DATABASE_URL .env.local 2>/dev/null || echo "DATABASE_URL tidak ditemukan di .env.local"
  ```
