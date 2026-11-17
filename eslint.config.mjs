import nextCoreWebVitals from 'eslint-config-next/core-web-vitals'
import nextTypescript from 'eslint-config-next/typescript'

// Flat config (ESLint 9) — terjemahan dari .eslintrc.json lama.
const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/consistent-type-imports': ['warn', { prefer: 'type-imports' }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      'prefer-const': 'error',
      // Aturan baru react-hooks v7 (berorientasi React Compiler) yang belum ada di
      // ESLint 8 — dimatikan supaya migrasi tidak mengubah baseline lint (0 warning).
      // Pola yang ditandai (Date.now() di komponen, setState di effect untuk deteksi
      // fitur browser) sudah dipakai dan sengaja; tinjau terpisah kalau mau adopsi Compiler.
      'react-hooks/purity': 'off',
      'react-hooks/set-state-in-effect': 'off',
    },
  },
  {
    // Script CLI (prisma db seed) — console.log adalah output progres yang
    // memang dimaksudkan untuk terminal, bukan debug log yang lolos ke app.
    files: ['prisma/seed.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    ignores: ['.next/**', 'node_modules/**', 'next-env.d.ts', 'coverage/**'],
  },
]

export default eslintConfig
