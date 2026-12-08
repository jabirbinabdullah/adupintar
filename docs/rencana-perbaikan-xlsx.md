# Rencana: perbaikan kerentanan `xlsx`

Status: disetujui dan dikerjakan (disusun 8 Desember 2026).

## Masalah

- Terpasang `xlsx` 0.18.5, versi terakhir di registry npm.
- Dua advisory: prototype pollution (GHSA-4r6h-8v6p-xvw6, diperbaiki di 0.19.3) dan ReDoS (GHSA-5pgg-2g8v-p4x9, diperbaiki di 0.20.2).
- Perbaikannya hanya diterbitkan di CDN resmi SheetJS. Versi saat ini 0.20.3.
- `audit-ci.jsonc` meng-allowlist `xlsx` dengan alasan "No fix available". Alasan itu tidak berlaku lagi.
- Yang membaca file dari luar hanya `pages/api/admin/questions/import.ts` (dijaga role ADMIN).

## Langkah (satu PR, branch `fix/xlsx-0.20.3`, di worktree tersendiri)

1. Unduh `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` ke `vendor/`, catat SHA-256-nya di deskripsi PR.
2. `npm rm xlsx`, lalu `npm i file:vendor/xlsx-0.20.3.tgz`. Berubah: `package.json`, `package-lock.json`.
3. Hapus entri `xlsx` beserta komentarnya dari `audit-ci.jsonc`.
4. Verifikasi:
   - `powershell -ExecutionPolicy Bypass -File scripts/ci-local.ps1`
   - `npm run build`
   - `npm audit` tidak lagi menyebut `xlsx`
   - Tes yang ada: `tests/api/xlsxImport.test.ts`, `tests/api/assessmentExport.test.ts`
   - Ekspor kompetisi dan unduh template: periksa apakah sudah ada tesnya. Bila belum, tambahkan tes kecil yang membaca ulang file hasilnya.
5. Jalankan `/security-review` (menyentuh upload), lalu commit, push, buka PR.

Kode di `pages/api/` diperkirakan tidak perlu diubah. Tes dan build yang membuktikannya.

## Keputusan

| Keputusan          | Usulan                               | Alasan                                                                  |
| ------------------ | ------------------------------------ | ----------------------------------------------------------------------- |
| Sumber paket       | Simpan tarball di `vendor/`          | Disarankan dokumentasi SheetJS; CI dan Vercel tidak bergantung pada CDN |
| Alternatif ditolak | URL CDN langsung; ganti ke `exceljs` | URL: build gagal bila CDN mati. `exceljs`: harus menulis ulang kode     |

## Risiko

- Dependabot tidak akan memperbarui paket dari file lokal. Pembaruan SheetJS harus dicek manual.
- `npm audit` mungkin tidak lagi memantau paket ini dengan andal.
- Perilaku baca/tulis bisa sedikit berbeda antara 0.18.5 dan 0.20.3.

## Di luar cakupan

- Lima kerentanan sedang di rantai Sentry (PR terpisah).
- Pengetatan `import.ts` (validasi Zod, batas jumlah baris).
