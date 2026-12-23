---
name: competition-flow
description: Panduan dan template untuk endpoint lifecycle kompetisi di Adu Pintar — status machine, pola auth, Socket.io emit, dan notifikasi peserta. Gunakan saat menambah atau mengubah endpoint di pages/api/competitions/[id]/.
---

Kerjakan endpoint kompetisi sesuai pola yang sudah ada di Adu Pintar.

## Status Machine Kompetisi

```
PENDING ──── start ────▶ IN_PROGRESS ──── finish ────▶ FINISHED
   │                          │
   └── invite / register      └── match actions ([matchId].ts)
```

Setiap endpoint wajib menjaga transisi status ini — jangan izinkan aksi di luar status yang sesuai.

## Tipe Akses

| Endpoint                                                                                | Siapa yang boleh                                                                              |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `start`, `finish`, `delete`, `edit`, `poster`, `matches/[matchId]`, `export`, `sponsor` | ADMIN **atau** ketua tim penyelenggara (`canManageCompetition` di `lib/competitionAccess.ts`) |
| `broadcast`, `init-quiz`, moderasi chat                                                 | ADMIN saja                                                                                    |
| `invite`                                                                                | ADMIN, ketua tim penyelenggara, **atau** peserta terdaftar                                    |
| `register`                                                                              | User login manapun (cek duplikat)                                                             |
| `standings`, `chat`                                                                     | Publik / user login                                                                           |

Untuk data peserta yang sampai ke browser, pakai `publicParticipantInclude` / `publicMatchInclude` dari `lib/publicParticipant.ts`.

---

## Template 1 — Aksi Admin-Only (POST, state transition)

Pola: `start.ts`, `finish.ts`, `delete.ts`

```typescript
import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { createNotifications } from '@/lib/notifications'
import type { NextApiResponseServerIO } from '../../socket'

export default async function handler(req: NextApiRequest, res: NextApiResponseServerIO) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })
  if (session.user.role !== 'ADMIN') return res.status(403).json({ error: 'Akses ditolak' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  const competition = await prisma.competition.findUnique({
    where: { id },
    include: { registrations: true },
  })
  if (!competition) return res.status(404).json({ error: 'Kompetisi tidak ditemukan' })

  // Guard status yang diperlukan — sesuaikan dengan aksi
  if (competition.status !== 'PENDING') {
    return res.status(400).json({ error: 'Kompetisi tidak dalam status yang sesuai' })
  }

  try {
    // Gunakan $transaction untuk operasi multi-step
    await prisma.$transaction([
      // ... operasi DB
      prisma.competition.update({ where: { id }, data: { status: 'IN_PROGRESS' } }),
    ])

    // Kirim notifikasi ke semua peserta (opsional)
    const regsWithUser = await prisma.registration.findMany({
      where: { competitionId: id },
      include: { user: true, team: { include: { members: true } } },
    })
    const userIds = regsWithUser.flatMap((r) =>
      r.user ? [r.user.id] : (r.team?.members.map((m) => m.id) ?? [])
    )
    const io = res.socket?.server?.io
    await createNotifications(
      userIds,
      'COMPETITION_STARTED',
      `Kompetisi "${competition.name}" telah dimulai!`,
      io
    )

    return res.status(200).json({ data: { message: 'Berhasil' } })
  } catch (error) {
    console.error('[competitions/id/namaAksi] error:', error)
    return res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
```

---

## Template 2 — Aksi Peserta + Admin (POST dengan Zod body)

Pola: `invite.ts`, `register.ts`

```typescript
import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { z } from 'zod'

const InputSchema = z.object({
  // field: z.string().min(1),
})

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  // Cek akses: admin atau peserta terdaftar
  const isAdmin = session.user.role === 'ADMIN'
  if (!isAdmin) {
    const registration = await prisma.registration.findFirst({
      where: { competitionId: id, userId: session.user.id },
    })
    if (!registration) return res.status(403).json({ error: 'Akses ditolak' })
  }

  const parsed = InputSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Input tidak valid' })
  }

  const competition = await prisma.competition.findUnique({ where: { id } })
  if (!competition) return res.status(404).json({ error: 'Kompetisi tidak ditemukan' })
  if (competition.status !== 'PENDING') {
    return res.status(400).json({ error: 'Aksi tidak tersedia untuk kompetisi ini' })
  }

  try {
    // ... logika utama
    return res.status(201).json({ data: { message: 'Berhasil' } })
  } catch (error) {
    console.error('[competitions/id/namaAksi] error:', error)
    return res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
```

---

## Template 3 — Read Endpoint (GET, publik atau login)

Pola: `standings.ts`, `chat.ts`

```typescript
import type { NextApiRequest, NextApiResponse } from 'next'
import prisma from '@/lib/prisma'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const { id } = req.query
  if (typeof id !== 'string') return res.status(400).json({ error: 'ID tidak valid' })

  try {
    const data = await prisma.competition.findUnique({
      where: { id },
      include: {/* sesuaikan */},
    })
    if (!data) return res.status(404).json({ error: 'Kompetisi tidak ditemukan' })
    return res.status(200).json({ data })
  } catch (error) {
    console.error('[competitions/id/namaEndpoint] error:', error)
    return res.status(500).json({ error: 'Terjadi kesalahan server' })
  }
}
```

---

## Socket.io — Emit ke Room Kompetisi

Untuk emit event real-time setelah perubahan state:

```typescript
// Tipe response yang support Socket.io
import type { NextApiResponseServerIO } from '../../socket'

// Dalam handler:
const io = res.socket?.server?.io
if (io) {
  io.to(`competition:${id}`).emit('competition:updated', { status: 'IN_PROGRESS' })
}
```

Nama event yang sudah dipakai: `competition:updated`, `match:updated`, `chat:message`.

---

## Checklist Sebelum Commit

- [ ] Method guard di baris pertama handler
- [ ] Auth check sebelum query DB apapun
- [ ] `competitionId` diambil dari `req.query.id` dengan `typeof id !== 'string'` guard
- [ ] Status guard sesuai aksi (lihat tabel status machine)
- [ ] `safeParse` untuk semua body input — jangan `parse`
- [ ] `$transaction` jika ada lebih dari satu operasi DB yang harus atomic
- [ ] `createNotifications` + `io.emit` setelah lifecycle event penting
- [ ] `console.error` dengan prefix `[competitions/id/namaAksi]`
- [ ] Response hanya `{ data }` atau `{ error }` — tidak campur
