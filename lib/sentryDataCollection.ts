import type { NodeOptions } from '@sentry/nextjs'

// Header dan parameter yang bisa memuat IP atau identitas pengguna.
const deny = ['forwarded', '-ip', 'remote-', 'via', '-user']

// Bawaan Sentry v11 mengumpulkan hampir semua data bila `dataCollection` tidak diisi
// (cookie, isi request, data query database). Dibatasi di sini agar minimal sama ketatnya
// dengan bawaan v10. Dipakai oleh ketiga sentry.*.config.ts.
// Catatan: `httpBodies: []` tidak menghapus `req.body` yang dilampirkan wrapper API route
// Sentry (sama seperti v10). Tangani itu sebelum instrumentasi server diaktifkan.
export const sentryDataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: { deny }, response: { deny } },
  httpBodies: [],
  urlQueryParams: { deny },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  graphQL: { document: false, variables: false },
  databaseQueryData: false,
  queues: false,
} satisfies NodeOptions['dataCollection']
