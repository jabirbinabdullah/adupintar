// Tambahkan matcher khusus DOM ke Vitest, seperti:
// expect(element).toBeInTheDocument()
// expect(element).toHaveTextContent('...')
import '@testing-library/jest-dom/vitest'

// lib/rateLimit.ts fallback ke success:true tanpa hit Redis kalau env Upstash
// tidak diset (untuk dev lokal tanpa Redis) — test butuh env ini supaya jalur
// rate-limiting asli (yang di-mock lewat @/lib/redis) benar-benar dieksekusi.
process.env.UPSTASH_REDIS_REST_URL ??= 'http://localhost:00000'
process.env.UPSTASH_REDIS_REST_TOKEN ??= 'test-token'
