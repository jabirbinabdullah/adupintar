#!/usr/bin/env bash
# CI lokal (Linux/macOS): langkah yang sama dengan .github/workflows/ci.yml dan
# secret-scan.yml. Bukti "hijau" sebelum PR bila CI GitHub Actions tidak bisa
# jalan (kuota/billing habis). Lihat scripts/ci-local.ps1 untuk versi Windows.
#   bash scripts/ci-local.sh
# Prasyarat: Node.js, Git, dan salah satu dari: Docker yang berjalan (gitleaks
# via image resmi, sama seperti CI) atau binary `gitleaks` native di PATH
# (fallback otomatis kalau Docker tidak tersedia — mis. sandbox tanpa daemon).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Nilai uji yang sama dengan env di workflow CI (bukan kredensial); env yang
# sudah di-set oleh caller tidak ditimpa.
export DATABASE_URL="${DATABASE_URL:-postgresql://postgres:postgres@localhost:5432/adupintar_test}"
export NEXTAUTH_SECRET="${NEXTAUTH_SECRET:-ci-secret-not-used-in-tests}"
export NEXTAUTH_URL="${NEXTAUTH_URL:-http://localhost:3000}"
export REDIS_URL="${REDIS_URL:-redis://localhost:6379}"

CYAN='\033[36m'
RED='\033[31m'
GREEN='\033[32m'
RESET='\033[0m'

run_step() {
  local name="$1"
  shift
  echo -e "${CYAN}==> ${name}${RESET}"
  if ! "$@"; then
    echo -e "${RED}CI lokal GAGAL di langkah: ${name}${RESET}"
    exit 1
  fi
}

run_step "npm ci" npm ci
run_step "prisma generate" npx prisma generate
run_step "Prettier" npx prettier --check .
run_step "Lint" npm run lint
run_step "Typecheck" npm run type-check
run_step "Audit" npm run audit
run_step "Unit test" npm test

# --- Secret scan (gitleaks): pengganti job pemindaian rahasia di GitHub Actions.
# Temuan lama yang sudah diperiksa (salah deteksi) dicatat di .gitleaksignore.
# Samakan versi dengan .github/workflows/secret-scan.yml dan .husky/pre-commit.
GITLEAKS_VERSION="v8.30.1"
GITLEAKS_IMAGE="ghcr.io/gitleaks/gitleaks:${GITLEAKS_VERSION}"

gitleaks_ignore_args=()
if [ -f .gitleaksignore ]; then
  gitleaks_ignore_args=(--gitleaks-ignore-path /ignore/.gitleaksignore)
fi

run_gitleaks_docker() {
  # Pindai salinan mirror, bukan folder ini: di worktree, .git menunjuk ke
  # folder lain yang tidak terlihat dari dalam container (sama seperti alasan
  # di ci-local.ps1).
  local root mirror
  root="$(pwd)"
  mirror="$(mktemp -d)/gitleaks-mirror" || return $?
  trap 'rm -rf "$mirror"' RETURN

  git clone --quiet --mirror "$root" "$mirror" || return $?

  local ignore_mount=()
  if [ -f .gitleaksignore ]; then
    ignore_mount=(-v "$root/.gitleaksignore:/ignore/.gitleaksignore:ro")
  fi

  # Salinan sementara buatan skrip ini: tandai tepercaya agar git di container
  # tidak menolaknya bila pemilik file berbeda dari user container.
  local git_env=(-e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e GIT_CONFIG_VALUE_0=/repo)

  # gitleaks tetap keluar 0 ("0 commits scanned") bila git gagal di dalam
  # container, jadi pastikan dulu salinan repo terbaca dari sana.
  if ! docker run --rm -u "$(id -u):$(id -g)" --network none "${git_env[@]}" \
    -v "$mirror:/repo:ro" --entrypoint git "$GITLEAKS_IMAGE" \
    -C /repo rev-parse --verify --quiet HEAD >/dev/null; then
    echo "Salinan repo tidak terbaca dari dalam container; pemindaian dibatalkan." >&2
    return 1
  fi

  echo "--- riwayat commit"
  docker run --rm -u "$(id -u):$(id -g)" --network none "${git_env[@]}" \
    -v "$mirror:/repo:ro" ${ignore_mount[@]+"${ignore_mount[@]}"} -w /repo \
    "$GITLEAKS_IMAGE" git . --redact --no-banner -v \
    ${gitleaks_ignore_args[@]+"${gitleaks_ignore_args[@]}"} || return $?

  echo "--- perubahan belum di-commit"
  local added_lines
  added_lines="$(git -C "$root" diff HEAD --no-color --no-ext-diff -U0 | { grep '^+' || true; } | cut -c2-)" || return $?
  if [ -n "$added_lines" ]; then
    printf '%s\n' "$added_lines" \
      | docker run --rm -i --network none "$GITLEAKS_IMAGE" stdin --redact --no-banner -v || return $?
  else
    echo "(tidak ada baris baru yang belum di-commit)"
  fi
}

# Kedua fungsi dipanggil dengan `|| gitleaks_rc=$?`, sehingga `set -e` tidak
# berlaku di dalamnya: tiap langkah yang bisa gagal wajib `|| return $?`.
# Array kosong ditulis ${a[@]+"${a[@]}"} agar aman dengan `set -u` di bash 3.2.
run_gitleaks_native() {
  echo "Docker tidak tersedia/tidak berjalan — pakai binary 'gitleaks' native di PATH." >&2
  local ignore_args=()
  if [ -f .gitleaksignore ]; then
    ignore_args=(--gitleaks-ignore-path .gitleaksignore)
  fi

  echo "--- riwayat commit"
  gitleaks git . --redact --no-banner -v ${ignore_args[@]+"${ignore_args[@]}"} || return $?

  echo "--- perubahan belum di-commit"
  local added_lines
  added_lines="$(git diff HEAD --no-color --no-ext-diff -U0 | { grep '^+' || true; } | cut -c2-)" || return $?
  if [ -n "$added_lines" ]; then
    printf '%s\n' "$added_lines" | gitleaks stdin --redact --no-banner -v || return $?
  else
    echo "(tidak ada baris baru yang belum di-commit)"
  fi
}

echo -e "${CYAN}==> Secret scan (gitleaks)${RESET}"
gitleaks_rc=0
if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  run_gitleaks_docker || gitleaks_rc=$?
elif command -v gitleaks >/dev/null 2>&1; then
  run_gitleaks_native || gitleaks_rc=$?
else
  echo "Docker tidak jalan dan binary 'gitleaks' tidak ditemukan di PATH." >&2
  echo "Jalankan salah satu: nyalakan Docker Desktop/daemon, atau unduh gitleaks ${GITLEAKS_VERSION}" >&2
  echo "dari https://github.com/gitleaks/gitleaks/releases dan taruh di PATH." >&2
  gitleaks_rc=1
fi

if [ "$gitleaks_rc" -ne 0 ]; then
  echo -e "${RED}CI lokal GAGAL di langkah: Secret scan (gitleaks)${RESET}"
  exit "$gitleaks_rc"
fi

echo -e "${GREEN}CI lokal HIJAU${RESET}"
