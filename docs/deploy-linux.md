# Deploy ke server Linux

Panduan menjalankan Adu Pintar di satu server Linux dengan PostgreSQL lokal. Redis tetap memakai Upstash. Contoh perintah untuk Ubuntu 24.04 atau Debian 12.

Berkas konfigurasinya ada di `deploy/linux/`. Ganti `adupintar.example.com` dan tulisan dalam `<...>` dengan milik Anda.

## Susunan di server

| Lokasi                    | Isi                                                  |
| ------------------------- | ---------------------------------------------------- |
| `/opt/adupintar/.env`     | Pengaturan dan rahasia, dipakai semua rilis          |
| `/opt/adupintar/repo`     | Salinan repo, sumber kode untuk deploy               |
| `/opt/adupintar/releases` | Tiga rilis terakhir, masing-masing di folder sendiri |
| `/opt/adupintar/current`  | Symlink ke rilis yang sedang berjalan                |
| `/var/backups/adupintar`  | Cadangan database 14 hari terakhir                   |

Jalankan satu proses aplikasi saja, jangan mode cluster: Socket.io menyimpan koneksi di memori proses.

## 1. Siapkan server

Dibutuhkan Node.js 22.12 atau lebih baru di `/usr/bin/node` (misalnya dari NodeSource), dan RAM sekitar 2 GB untuk build.

```bash
sudo apt install postgresql nginx git curl certbot python3-certbot-nginx
node --version

sudo useradd --system --home-dir /opt/adupintar --shell /usr/sbin/nologin adupintar
sudo install -d -o adupintar -g adupintar /opt/adupintar /opt/adupintar/releases
sudo install -d -o postgres -g postgres -m 700 /var/backups/adupintar
sudo -u adupintar -H git clone https://github.com/jabirbinabdullah/adupintar.git /opt/adupintar/repo
```

Buka hanya port SSH, 80, dan 443 di firewall. Port 3000 (aplikasi) dan 5432 (PostgreSQL) hanya didengarkan di `localhost`.

## 2. Buat database

```bash
sudo -u postgres createuser --pwprompt adupintar
sudo -u postgres createdb -O adupintar adupintar
```

Nama database harus `adupintar`, karena dipakai oleh `adupintar-backup.service`. Untuk memindahkan data dari Neon, lihat [Memindahkan data](#memindahkan-data-dari-neon).

## 3. Isi `.env`

```bash
sudo install -o adupintar -g adupintar -m 600 /opt/adupintar/repo/.env.production.example /opt/adupintar/.env
sudo nano /opt/adupintar/.env
```

Yang berbeda dari Vercel:

| Variabel                   | Isi di server Linux                                               |
| -------------------------- | ----------------------------------------------------------------- |
| `DATABASE_URL`             | `postgresql://adupintar:<sandi>@localhost:5432/adupintar`         |
| `DATABASE_URL_UNPOOLED`    | Hapus barisnya, hanya dipakai build Vercel                        |
| `NEXTAUTH_URL`             | `https://adupintar.example.com`                                   |
| `UPSTASH_REDIS_REST_URL`   | Sama seperti sebelumnya. Tanpa ini kuis live dan solo tidak jalan |
| `UPSTASH_REDIS_REST_TOKEN` | Sama seperti sebelumnya                                           |
| `CRON_SECRET`              | Hasil `openssl rand -hex 32`                                      |

Pakai kata sandi database yang hanya berisi huruf dan angka. Karakter seperti `@`, `/`, `#`, dan `$` harus di-escape di URL.

`NEXTAUTH_SECRET` yang sama dengan sebelumnya membuat pengguna tetap login selama domainnya sama. Variabel `NEXT_PUBLIC_*` dibaca saat build, jadi perubahannya baru berlaku setelah deploy ulang.

## 4. Pasang layanan

```bash
cd /opt/adupintar/repo/deploy/linux
sudo install -m 644 systemd/* /etc/systemd/system/
sudo install -m 440 sudoers /etc/sudoers.d/adupintar
sudo visudo -c
sudo systemctl daemon-reload
```

## 5. Deploy pertama

```bash
sudo -u adupintar -H /opt/adupintar/repo/deploy/linux/deploy.sh
sudo systemctl enable adupintar.service
sudo systemctl enable --now adupintar-{streak-reminder,league-finalize,weekly-ai-summary,backup}.timer
```

## 6. Nginx dan HTTPS

```bash
sudo install -m 644 /opt/adupintar/repo/deploy/linux/nginx.conf /etc/nginx/sites-available/adupintar
sudo nano /etc/nginx/sites-available/adupintar   # ganti server_name
sudo ln -s /etc/nginx/sites-available/adupintar /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d adupintar.example.com
```

HTTPS wajib: cookie login, notifikasi push, dan PWA tidak bekerja tanpanya.

Kalau memakai Cloudflare atau proxy lain di depan Nginx, atur modul `realip` supaya `$remote_addr` berisi alamat pengunjung. Tanpa itu semua pengunjung dianggap satu alamat dan cepat terkena batas login.

Tambahkan juga alamat callback baru di Google dan Facebook:

- `https://adupintar.example.com/api/auth/callback/google`
- `https://adupintar.example.com/api/auth/callback/facebook`

## Deploy berikutnya

```bash
sudo -u adupintar -H /opt/adupintar/current/deploy/linux/deploy.sh            # master terbaru
sudo -u adupintar -H /opt/adupintar/current/deploy/linux/deploy.sh v1.3.0     # tag atau commit tertentu
```

Skrip membangun rilis baru di folder terpisah, mencadangkan database, menjalankan migrasi, lalu memindahkan `current`. Situs hanya terputus sebentar saat aplikasi dimulai ulang. Kalau versi baru tidak sehat, rilis sebelumnya dipasang lagi otomatis.

Migrasi berjalan sebelum versi baru aktif dan tidak ikut dibatalkan, jadi harus tetap cocok dengan kode lama (lihat [Rilis dan rollback](rilis-dan-rollback.md)).

Kalau berkas di `deploy/linux/systemd` berubah, ulangi langkah 4 dari `/opt/adupintar/current/deploy/linux`.

### Rollback manual

```bash
ls /opt/adupintar/releases
sudo -u adupintar ln -sfn /opt/adupintar/releases/<rilis> /opt/adupintar/current
sudo systemctl restart adupintar
```

## Memindahkan data dari Neon

Lakukan setelah langkah 4 dan **sebelum** deploy pertama, selagi database baru masih kosong.

1. Cek versi server Neon dengan `SELECT version();`. `pg_dump` dan PostgreSQL di server tidak boleh lebih lama dari versi itu.
2. Hentikan situs lama (pause project di Vercel) supaya tidak ada data baru yang tertinggal.
3. Salin datanya. Pakai connection string Neon tanpa `-pooler`:

```bash
umask 077
pg_dump --no-owner --no-acl -Fc "<URL Neon>" -f ~/neon.dump
pg_restore --no-owner --no-acl --exit-on-error -d "postgresql://adupintar:<sandi>@localhost:5432/adupintar" ~/neon.dump
```

4. Lanjutkan ke langkah 5, uji situsnya, lalu arahkan DNS ke server baru.
5. Simpan database Neon sampai server baru terbukti stabil, dan hapus `~/neon.dump` kalau sudah tidak dipakai.

Setelah pindah, jangan aktifkan lagi project Vercel dengan database Neon: setiap merge ke `master` akan membuat deploy di sana, dan pengingat bisa terkirim dua kali.

## Cadangan dan pemulihan

Database dicadangkan setiap hari pukul 02.15 WIB dan sebelum setiap migrasi. Cadangan ini berada di server yang sama, jadi salin rutin ke tempat lain.

```bash
sudo systemctl start adupintar-backup          # cadangkan sekarang
sudo ls -l /var/backups/adupintar
```

Uji pemulihan ke database sementara dulu:

```bash
sudo -u postgres createdb -O adupintar adupintar_uji
sudo -u postgres pg_restore --exit-on-error -d adupintar_uji /var/backups/adupintar/<berkas>.dump
```

## Memeriksa masalah

```bash
systemctl status adupintar
journalctl -u adupintar -n 100 --no-pager
systemctl list-timers 'adupintar-*'
sudo systemctl start adupintar-cron@streak-reminder    # jalankan cron sekarang, mengirim notifikasi sungguhan
journalctl -u 'adupintar-cron@*' -n 50 --no-pager
```

| Gejala                                    | Kemungkinan penyebab                                                               |
| ----------------------------------------- | ---------------------------------------------------------------------------------- |
| Kuis live tidak tersambung                | Header `Upgrade` di Nginx, atau aplikasi dijalankan tanpa `adupintar.service`      |
| Kuis live dan solo error                  | `UPSTASH_REDIS_REST_*` kosong atau salah, atau server tidak bisa mengakses Upstash |
| Cron gagal dengan 401                     | `CRON_SECRET` di `.env` berubah tanpa `systemctl restart adupintar`                |
| Login Google kembali ke alamat yang salah | `NEXTAUTH_URL` atau alamat callback belum diperbarui                               |

Server Socket.io baru dibuat saat `/api/socket` pertama kali dibuka. `adupintar.service` membukanya otomatis setiap kali aplikasi menyala; kalau menjalankan `npm start` sendiri, buka alamat itu sekali.
