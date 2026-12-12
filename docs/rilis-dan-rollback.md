# Rilis dan rollback

Dokumen ini menjawab tiga pertanyaan: versi mana yang sedang berjalan, bagaimana membuat rilis, dan bagaimana kembali ke versi sebelumnya.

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

## Yang belum dipastikan

- **Cara migrasi dijalankan di production.** Skrip `build` hanya `prisma generate && next build`. Skill `prisma-migrate` menyebut `prisma migrate deploy` perlu dijalankan saat deploy, tetapi belum tercatat di mana langkah itu dijalankan. Pemilik proyek perlu mengisi bagian ini setelah memeriksa pengaturan build di Vercel.
- **Jadwal cron.** `vercel.json` (berisi `buildCommand`, wilayah `sin1`, dan tiga jadwal cron: `streak-reminder`, `league-finalize`, `weekly-ai-summary`) dihapus pada 15 Oktober 2026 dengan alasan "belum siap deploy, sampai ada keputusan platform deploy". Sejak itu tidak ada jadwal cron di repo. Pemilik proyek perlu memutuskan apakah file itu dikembalikan atau jadwalnya diatur di tempat lain.
