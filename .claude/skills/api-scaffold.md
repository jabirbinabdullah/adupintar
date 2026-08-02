---
name: api-scaffold
description: Scaffold API route baru di pages/api/ dengan pattern wajib Adu Pintar: Zod validation, getServerSession auth check, response format {data}/{error}, dan HTTP method guard. Gunakan saat membuat endpoint baru.
---

Buat API route baru di Adu Pintar sesuai konvensi yang sudah ada.

## Input yang Dibutuhkan

Tanyakan kepada user (jika belum disebutkan):

1. **Path endpoint** — misal: `pages/api/competitions/[id]/results.ts`
2. **HTTP methods** — GET, POST, PUT, DELETE (bisa lebih dari satu)
3. **Perlu auth?** — ya/tidak
4. **Input schema** — field apa yang diterima (untuk POST/PUT)
5. **Apa yang dikembalikan** — deskripsi singkat response

## Template Dasar

```typescript
import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/pages/api/auth/[...nextauth]'
import { z } from 'zod'

// Schema validasi input (hapus jika GET only)
const InputSchema = z.object({
  // field: z.string().min(1),
})

type ResponseData = {
  data?: unknown
  error?: string
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ResponseData>) {
  // Guard HTTP method
  if (!['GET', 'POST'].includes(req.method ?? '')) {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  // Auth check (hapus jika endpoint publik)
  const session = await getServerSession(req, res, authOptions)
  if (!session) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  try {
    if (req.method === 'GET') {
      // TODO: implementasi GET
      return res.status(200).json({ data: null })
    }

    if (req.method === 'POST') {
      const parsed = InputSchema.safeParse(req.body)
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0].message })
      }

      // TODO: implementasi POST
      return res.status(201).json({ data: null })
    }
  } catch (err) {
    console.error('[NamaEndpoint] error:', err)
    return res.status(500).json({ error: 'Internal server error' })
  }
}
```

## Langkah Implementasi

1. Buat direktori jika belum ada
2. Tulis file sesuai template di atas, sesuaikan:
   - Nama method handler di log error (misal: `[competitions/results]`)
   - Isi schema Zod sesuai input user
   - HTTP methods yang diperlukan
   - Hapus blok auth jika endpoint publik
3. Jika ada dynamic route (`[id]`), ambil parameter dengan:
   ```typescript
   const { id } = req.query
   if (!id || typeof id !== 'string') {
     return res.status(400).json({ error: 'ID tidak valid' })
   }
   ```
4. Setelah file dibuat, tampilkan path lengkap dan contoh curl untuk test manual.

## Aturan Wajib

- Selalu gunakan `safeParse` (bukan `parse`) untuk Zod — hindari unhandled throw
- `console.error` di catch harus menyertakan nama endpoint sebagai prefix
- Response **hanya** `{ data: ... }` atau `{ error: "..." }` — tidak campur keduanya
- Status code: 200 GET, 201 POST create, 400 bad input, 401 unauth, 403 forbidden, 404 not found, 500 server error
