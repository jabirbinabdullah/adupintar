# Rilis dan rollback

Dokumen ini menjawab tiga pertanyaan: versi mana yang sedang berjalan, bagaimana membuat rilis, dan bagaimana kembali ke versi sebelumnya.

Dokumen ini membahas deploy di Vercel. Untuk server Linux sendiri, lihat [Deploy ke server Linux](deploy-linux.md).

## Versi yang sedang berjalan

- Tiap rilis punya tag Git `vX.Y.Z` di GitHub (daftar: `git tag -l 'v*'`).
- Vercel mencatat deploy per commit. Lihat di dashboard Vercel, menu Deployments, deploy berlabel Production. Dari terminal: `gh api repos/jabirbinabdullah/adupintar/deployments --jq '.[0] | "\(.sha[0:7]) \(.environment)"'`.
- Cocokkan SHA itu dengan tag: `git describe --tags <sha>`.

## Membuat rilis

1. Buat PR yang memindahkan isi `[Unreleased]` di `CHANGELOG.md` ke bagian baru `[X.Y.Z] — tanggal`, dan menaikkan `version` di `package.json` serta `package-lock.json`.
2. Merge PR itu ke `master`.
3. Beri tag pada commit hasil merge, lalu kirim ke GitHub:

```bash
git fetch origin
git tag -a vX.Y.Z <sha-commit-merge> -m "Rilis X.Y.Z (tanggal)"
git push origin vX.Y.Z
```

Tag hanya dibuat dari commit di `master`. Tag yang sudah dikirim tidak diubah; bila salah, buat tag versi berikutnya.

## Kembali ke versi sebelumnya

**Kode.** Ada dua cara:

- Di dashboard Vercel, buka Deployments, pilih deploy Production sebelumnya yang sehat, lalu jadikan Production lagi (menu rollback atau promote; nama menu bisa berbeda di paket Anda). Ini cepat, tetapi `master` di Git tidak berubah.
- Di Git: buat branch, jalankan `git revert <sha>` untuk commit bermasalah, lalu buka PR seperti biasa. Ini lebih lambat, tetapi riwayatnya tercatat.

**Database.** Migrasi Prisma hanya maju. Mengembalikan kode tidak membatalkan migrasi yang sudah berjalan. Karena itu:

- Tulis migrasi yang kompatibel dengan kode lama: tambah kolom dulu (boleh kosong), baru hapus kolom di rilis berikutnya setelah kode tidak lagi memakainya.
- Sebelum merilis versi yang berisi migrasi, pastikan ada cadangan atau titik pemulihan database di penyedia database (Neon).

## Migrasi database saat deploy

Di Vercel, build command-nya `npm run vercel-build` (lihat `vercel.json`, yang mengalahkan pengaturan Build Command di dashboard):

- **Production:** `prisma generate` → `prisma migrate deploy` → `next build`. Kalau migrasi gagal, build gagal dan deploy production yang lama tetap berjalan. Kalau `next build` yang gagal, migrasi **sudah terlanjur diterapkan**, jadi migrasi harus tetap cocok dengan kode lama.
- **Preview:** migrasi tidak dijalankan.

Pengaturan di Vercel:

- "Enable access to System Environment Variables" harus aktif. Tanpa `VERCEL_ENV`, build sengaja gagal.
- Isi `DATABASE_URL_UNPOOLED` (environment Production) dengan connection string Neon tanpa `-pooler`. Kalau kosong, migrasi memakai `DATABASE_URL`.

Build lokal dan CI tetap `npm run build`, yang tidak menyentuh database.

## Jadwal cron

`vercel.json` memuat tiga jadwal (waktu UTC) dan wilayah `sin1`:

| Endpoint                      | Jadwal            | Fungsi                         |
| ----------------------------- | ----------------- | ------------------------------ |
| `/api/cron/streak-reminder`   | setiap hari 12:00 | pengingat streak               |
| `/api/cron/league-finalize`   | Minggu 17:10      | finalisasi liga mingguan       |
| `/api/cron/weekly-ai-summary` | Minggu 17:30      | ringkasan performa mingguan AI |

Ketiganya menolak permintaan (401) bila `CRON_SECRET` belum diisi di environment Production Vercel. Pastikan variabel itu ada. File ini sempat dihapus pada 15 Oktober 2026 (commit `35c819a`) dan dikembalikan setelahnya.
