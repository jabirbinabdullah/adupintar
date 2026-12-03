# CI lokal: langkah yang sama dengan .github/workflows/ci.yml.
# Bukti "hijau" sebelum PR bila CI GitHub Actions tidak bisa jalan (kuota habis).
#   powershell -ExecutionPolicy Bypass -File scripts/ci-local.ps1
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
Write-Host 'CI lokal HIJAU' -ForegroundColor Green
