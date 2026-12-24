// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { planVercelBuild, runSteps } from '@/lib/vercelBuild'

const DIRECT = 'postgresql://u:p@ep-x.aws.neon.tech/db'
const POOLED = 'postgresql://u:p@ep-x-pooler.aws.neon.tech/db'

const commands = (env: Record<string, string | undefined>) =>
  planVercelBuild(env).steps.map((s) => s.command)

describe('planVercelBuild', () => {
  it('build production menjalankan migrasi sebelum next build', () => {
    expect(commands({ VERCEL_ENV: 'production', DATABASE_URL: DIRECT })).toEqual([
      'prisma generate',
      'prisma migrate deploy',
      'next build',
    ])
  })

  it.each(['preview', 'development', 'staging'])('build %s tidak menyentuh database', (env) => {
    expect(commands({ VERCEL_ENV: env, DATABASE_URL: DIRECT })).toEqual([
      'prisma generate',
      'next build',
    ])
  })

  it('gagal kalau VERCEL_ENV kosong, supaya migrasi tidak terlewat diam-diam', () => {
    expect(() => planVercelBuild({ DATABASE_URL: DIRECT })).toThrow(/System Environment Variables/)
  })

  it('migrasi memakai DATABASE_URL_UNPOOLED kalau ada, langkah lain tidak diubah', () => {
    const { steps, warnings } = planVercelBuild({
      VERCEL_ENV: 'production',
      DATABASE_URL: POOLED,
      DATABASE_URL_UNPOOLED: DIRECT,
    })

    expect(steps.map((s) => s.env)).toEqual([undefined, { DATABASE_URL: DIRECT }, undefined])
    expect(warnings).toEqual([])
  })

  it('memperingatkan kalau migrasi terpaksa lewat koneksi pooled', () => {
    const { steps, warnings } = planVercelBuild({
      VERCEL_ENV: 'production',
      DATABASE_URL: POOLED,
    })

    expect(steps[1].env).toBeUndefined()
    expect(warnings.join(' ')).toMatch(/DATABASE_URL_UNPOOLED/)
    expect(warnings.join(' ')).not.toContain(POOLED)
  })
})

describe('runSteps', () => {
  const { steps } = planVercelBuild({ VERCEL_ENV: 'production', DATABASE_URL: DIRECT })

  it('berhenti di langkah yang gagal: next build tidak jalan kalau migrasi gagal', () => {
    const run = vi.fn((step: { command: string }) =>
      step.command === 'prisma migrate deploy' ? 1 : 0
    )

    expect(runSteps(steps, run)).toBe(1)
    expect(run.mock.calls.map(([s]) => s.command)).toEqual([
      'prisma generate',
      'prisma migrate deploy',
    ])
  })

  it('mengembalikan 0 kalau semua langkah berhasil', () => {
    expect(runSteps(steps, () => 0)).toBe(0)
  })
})

describe('konfigurasi Vercel', () => {
  it('Vercel menjalankan skrip vercel-build', () => {
    const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'))
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'))

    expect(vercel.buildCommand).toBe('npm run vercel-build')
    expect(pkg.scripts['vercel-build']).toBe('tsx scripts/vercel-build.ts')
  })
})
