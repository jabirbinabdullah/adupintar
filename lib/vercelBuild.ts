// Rencana langkah build di Vercel (dipakai scripts/vercel-build.ts).
// Migrasi database hanya dijalankan pada build production: deploy preview bisa
// berasal dari branch yang belum di-merge dan tidak boleh mengubah skema.

export interface BuildStep {
  command: string
  // Env tambahan khusus untuk langkah ini.
  env?: Record<string, string>
}

export interface BuildPlan {
  steps: BuildStep[]
  warnings: string[]
}

export function planVercelBuild(env: Record<string, string | undefined>): BuildPlan {
  if (!env.VERCEL_ENV) {
    // Gagal, bukan lewati: tanpa VERCEL_ENV build production tidak bisa dikenali.
    throw new Error(
      'VERCEL_ENV kosong. Aktifkan "Enable access to System Environment Variables" ' +
        'di Vercel (Settings → Environment Variables), lalu deploy ulang.'
    )
  }

  const steps: BuildStep[] = [{ command: 'prisma generate' }]
  const warnings: string[] = []

  if (env.VERCEL_ENV === 'production') {
    // Prisma Migrate butuh koneksi langsung, bukan lewat pooler Neon.
    const directUrl = env.DATABASE_URL_UNPOOLED
    if (!directUrl && env.DATABASE_URL?.includes('-pooler.')) {
      warnings.push(
        'DATABASE_URL memakai pooler dan DATABASE_URL_UNPOOLED kosong: isi ' +
          'DATABASE_URL_UNPOOLED dengan connection string tanpa "-pooler".'
      )
    }
    steps.push({
      command: 'prisma migrate deploy',
      ...(directUrl ? { env: { DATABASE_URL: directUrl } } : {}),
    })
  }

  steps.push({ command: 'next build' })
  return { steps, warnings }
}

// Jalankan berurutan; berhenti di kegagalan pertama dan kembalikan exit code-nya.
export function runSteps(steps: BuildStep[], run: (step: BuildStep) => number): number {
  for (const step of steps) {
    const status = run(step)
    if (status !== 0) return status
  }
  return 0
}
