// Build command di Vercel (lihat vercel.json). Build lokal/CI tetap `npm run build`.
import { spawnSync } from 'node:child_process'
import { planVercelBuild, runSteps } from '../lib/vercelBuild'

const { steps, warnings } = planVercelBuild(process.env)
warnings.forEach((w) => console.warn(`[vercel-build] PERINGATAN: ${w}`))
console.warn(
  `[vercel-build] VERCEL_ENV=${process.env.VERCEL_ENV}: ${steps.map((s) => s.command).join(' → ')}`
)

process.exitCode = runSteps(steps, (step) => {
  const { status } = spawnSync(step.command, {
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, ...step.env },
  })
  return status ?? 1 // null = proses dihentikan sinyal
})
