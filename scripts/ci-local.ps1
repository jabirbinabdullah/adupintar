# CI lokal: langkah yang sama dengan .github/workflows/ci.yml dan secret-scan.yml.
# Bukti "hijau" sebelum PR bila CI GitHub Actions tidak bisa jalan (kuota habis).
#   powershell -ExecutionPolicy Bypass -File scripts/ci-local.ps1
# Prasyarat: Node.js, Git, dan Docker Desktop yang berjalan (untuk gitleaks).
# Berkas ini sengaja ASCII saja agar terbaca benar oleh Windows PowerShell 5.1.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

# Nilai uji yang sama dengan env di workflow CI (bukan kredensial); env yang sudah di-set tidak ditimpa.
$ciEnv = [ordered]@{
    DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/adupintar_test'
    NEXTAUTH_SECRET = 'ci-secret-not-used-in-tests'
    NEXTAUTH_URL = 'http://localhost:3000'
    REDIS_URL = 'redis://localhost:6379'
}
foreach ($k in $ciEnv.Keys) { if (-not (Test-Path "env:$k")) { Set-Item "env:$k" $ciEnv[$k] } }

$steps = @(
    @{ Name = 'npm ci'; Dir = '.'; Cmd = 'npm ci' },
    @{ Name = 'prisma generate'; Dir = '.'; Cmd = 'npx prisma generate' },
    @{ Name = 'Prettier'; Dir = '.'; Cmd = 'npx prettier --check .' },
    @{ Name = 'Lint'; Dir = '.'; Cmd = 'npm run lint' },
    @{ Name = 'Typecheck'; Dir = '.'; Cmd = 'npm run type-check' },
    @{ Name = 'Audit'; Dir = '.'; Cmd = 'npm run audit' },
    @{ Name = 'Unit test'; Dir = '.'; Cmd = 'npm test' }
)

foreach ($s in $steps) {
    Write-Host "==> $($s.Name)" -ForegroundColor Cyan
    Push-Location $s.Dir
    try { cmd /c $s.Cmd; $code = $LASTEXITCODE } finally { Pop-Location }
    if ($code -ne 0) {
        Write-Host "CI lokal GAGAL di langkah: $($s.Name)" -ForegroundColor Red
        exit $code
    }
}

# --- Secret scan (gitleaks): pengganti job pemindaian rahasia di GitHub Actions.
# Temuan lama yang sudah diperiksa (salah deteksi) dicatat di .gitleaksignore.
# Samakan versi dengan .github/workflows/secret-scan.yml dan .husky/pre-commit.
$gitleaksImage = 'ghcr.io/gitleaks/gitleaks:v8.30.1'

function Invoke-SecretScan {
    # docker dan git menulis log ke stderr; keberhasilan dinilai dari exit code.
    $ErrorActionPreference = 'Continue'
    docker info *> $null
    if ($LASTEXITCODE -ne 0) {
        Write-Host 'Docker tidak berjalan. Nyalakan Docker Desktop lalu ulangi.' -ForegroundColor Red
        return 1
    }
    $root = (Get-Location).Path
    $mirror = Join-Path ([IO.Path]::GetTempPath()) ('gitleaks-' + [guid]::NewGuid().ToString('N'))
    try {
        # Pindai salinan mirror, bukan folder ini: di worktree, .git menunjuk ke folder
        # lain yang tidak terlihat dari dalam container. Mirror memuat semua branch lokal.
        git clone --quiet --mirror $root $mirror
        if ($LASTEXITCODE -ne 0) { return $LASTEXITCODE }

        $ignoreArgs = @()
        $scanArgs = @()
        if (Test-Path (Join-Path $root '.gitleaksignore')) {
            $ignoreArgs = @('-v', "${root}\.gitleaksignore:/ignore/.gitleaksignore:ro")
            $scanArgs = @('--gitleaks-ignore-path', '/ignore/.gitleaksignore')
        }

        Write-Host '--- riwayat commit (semua branch)'
        docker run --rm --network none -v "${mirror}:/repo:ro" @ignoreArgs -w /repo `
            $gitleaksImage git . --redact --no-banner -v @scanArgs | Out-Host
        if ($LASTEXITCODE -ne 0) { return $LASTEXITCODE }

        # Baris tambahan yang belum di-commit (berkas baru yang belum di-add tidak ikut).
        Write-Host '--- perubahan belum di-commit'
        git diff HEAD --no-color --no-ext-diff -U0 |
            Where-Object { $_.StartsWith('+') } |
            ForEach-Object { $_.Substring(1) } |
            docker run --rm -i --network none $gitleaksImage stdin --redact --no-banner -v | Out-Host
        return $LASTEXITCODE
    }
    finally {
        Remove-Item -Recurse -Force $mirror -ErrorAction SilentlyContinue
    }
}

Write-Host '==> Secret scan (gitleaks)' -ForegroundColor Cyan
$code = Invoke-SecretScan
if ($code -ne 0) {
    Write-Host 'CI lokal GAGAL di langkah: Secret scan (gitleaks)' -ForegroundColor Red
    exit $code
}

Write-Host 'CI lokal HIJAU' -ForegroundColor Green
