#!/usr/bin/env bash
# Panggil satu endpoint /api/cron/<nama>. Dijalankan adupintar-cron@.service,
# yang mengisi CRON_SECRET dari .env.
set -euo pipefail

: "${CRON_SECRET:?CRON_SECRET belum diisi di .env}"

# Header lewat stdin supaya rahasianya tidak terlihat di daftar proses
printf 'Authorization: Bearer %s\n' "$CRON_SECRET" \
  | curl --noproxy '*' -fsS --max-time 900 -H @- "http://127.0.0.1:${PORT:-3000}/api/cron/$1"
