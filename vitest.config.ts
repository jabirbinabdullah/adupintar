import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  test: {
    // jsdom mensimulasikan lingkungan browser (DOM) di Node.js
    // diperlukan untuk test komponen React
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    // Batasi jumlah worker agar tidak timeout di mesin dengan resource terbatas
    pool: 'forks',
    forks: { maxForks: 2, minForks: 1 },
    testTimeout: 20000,
    coverage: {
      provider: 'v8',
      thresholds: {
        lines: 50,
        functions: 50,
        branches: 40,
        statements: 50,
      },
    },
    // Alias path agar '@/lib/...' bekerja di dalam test
    alias: {
      '@': path.resolve(__dirname, '.'),
      // Mock adapter NextAuth — tidak dibutuhkan saat unit test
      '@next-auth/prisma-adapter': path.resolve(__dirname, 'tests/__mocks__/prisma-adapter.ts'),
    },
  },
})
