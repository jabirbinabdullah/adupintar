// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'

const UNITS = 'deploy/linux/systemd'
const timer = (name: string) => readFileSync(`${UNITS}/adupintar-${name}.timer`, 'utf8')

const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
  crons: { path: string; schedule: string }[]
}

// Hanya bentuk yang dipakai vercel.json: menit jam * * (*|0)
function toOnCalendar(schedule: string): string {
  const match = /^(\d+) (\d+) \* \* (\*|0)$/.exec(schedule)
  if (!match) throw new Error(`Jadwal "${schedule}" belum didukung, perbarui test ini`)
  const [, minute, hour, day] = match
  const time = `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}:00 UTC`
  return `${day === '0' ? 'Sun ' : ''}*-*-* ${time}`
}

describe('jadwal cron di server Linux', () => {
  it.each(vercel.crons)('$path sama dengan vercel.json', ({ path, schedule }) => {
    const name = path.replace('/api/cron/', '')
    expect(timer(name)).toContain(`OnCalendar=${toOnCalendar(schedule)}\n`)
    expect(timer(name)).toContain(`Unit=adupintar-cron@${name}.service\n`)
  })

  it('setiap endpoint cron punya timer', () => {
    const endpoints = readdirSync('pages/api/cron').map((file) => file.replace(/\.ts$/, ''))
    for (const name of endpoints) expect(timer(name)).toContain('[Timer]')
  })
})
