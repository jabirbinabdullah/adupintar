#!/usr/bin/env bash
# Deploy Adu Pintar di server Linux. Panduan: docs/deploy-linux.md
#   sudo -u adupintar -H /opt/adupintar/current/deploy/linux/deploy.sh [branch|tag|sha]
#
# Tiap rilis dibangun di folder sendiri, jadi versi yang sedang berjalan tidak
# tersentuh selama build. Kalau versi baru tidak sehat, versi lama dipasang lagi
# (hanya kodenya: migrasi database tidak dibatalkan).
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/adupintar}"
PORT="${PORT:-3000}"
KEEP_RELEASES=3
release="" # global: dibaca trap EXIT setelah main() berakhir

switch_to() {
  # mv -T mengganti symlink secara atomik
  ln -sfn "$1" "$APP_DIR/current.baru"
  mv -T "$APP_DIR/current.baru" "$APP_DIR/current"
}

healthy() {
  # /competitions membaca database, jadi koneksi PostgreSQL ikut teruji
  curl --noproxy '*' -fsS -o /dev/null --max-time 10 --retry 5 --retry-delay 2 \
    --retry-all-errors "http://127.0.0.1:$PORT/competitions"
}

restart_app() {
  sudo -n /usr/bin/systemctl restart adupintar.service && healthy
}

main() {
  local ref="${1:-master}" repo="$APP_DIR/repo" sha previous

  exec 9>"$APP_DIR/.deploy.lock"
  flock -n 9 || { echo "Deploy lain sedang berjalan." >&2; exit 1; }
  [ -f "$APP_DIR/.env" ] || { echo "$APP_DIR/.env belum ada." >&2; exit 1; }

  git -C "$repo" fetch --quiet --tags --prune origin
  sha="$(git -C "$repo" rev-parse --verify --quiet "origin/$ref^{commit}" \
    || git -C "$repo" rev-parse --verify "$ref^{commit}")"
  release="$APP_DIR/releases/$(date -u +%Y%m%d%H%M%S)-${sha:0:7}"
  previous="$(readlink -f "$APP_DIR/current" || true)"
  [ -d "$previous" ] || previous=""

  echo "==> Menyiapkan $release"
  mkdir -p "$release"
  # Rilis yang gagal sebelum dipasang tidak ditinggalkan di disk
  trap 'rm -rf "$release"' EXIT
  git -C "$repo" archive "$sha" | tar -x -C "$release"
  ln -s "$APP_DIR/.env" "$release/.env"
  cd "$release"

  # NODE_ENV=production membuat npm melewati devDependencies yang dipakai build
  unset NODE_ENV
  HUSKY=0 npm ci --no-audit --no-fund
  npm run build

  echo "==> Mencadangkan database, lalu migrasi"
  sudo -n /usr/bin/systemctl start adupintar-backup.service
  npx prisma migrate deploy

  echo "==> Memasang versi baru"
  trap - EXIT
  switch_to "$release"
  if ! restart_app; then
    echo "Versi baru tidak sehat. Lihat: journalctl -u adupintar -n 100" >&2
    if [ -n "$previous" ]; then
      switch_to "$previous"
      restart_app && echo "Versi sebelumnya sudah dipasang lagi: $previous" >&2
    fi
    exit 1
  fi

  # Sisakan beberapa rilis terakhir untuk rollback; yang aktif tidak pernah dihapus
  find "$APP_DIR/releases" -mindepth 1 -maxdepth 1 -type d | sort -r \
    | tail -n +$((KEEP_RELEASES + 1)) | { grep -vxF "$release" || true; } | xargs -r rm -rf --
  echo "==> Selesai: ${sha:0:7}"
}

main "$@"
