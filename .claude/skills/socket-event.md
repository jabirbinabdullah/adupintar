---
name: socket-event
description: Scaffold Socket.io event baru di Adu Pintar secara simetris — handler di pages/api/socket.ts (server side) dan listener/emitter di sisi client (hook atau komponen). Gunakan saat menambah event real-time baru untuk quiz atau kompetisi.
---

Tambah Socket.io event baru di Adu Pintar. Event harus ditulis simetris: server dan client sekaligus agar nama event tidak pernah drift.

## Input yang Dibutuhkan

Tanyakan kepada user (jika belum disebutkan):

1. **Nama event** — misal: `quiz-time-up`, `competition-result`, `player-kicked` (pakai kebab-case, konsisten dengan pola yang ada)
2. **Arah event**:
   - `server → client` — server emit, client listen (misal: `new-question`, `quiz-finished`)
   - `client → server` — client emit, server listen + proses (misal: `submit-answer`, `start-quiz`)
   - `dua arah` — client trigger, server proses dan broadcast balik
3. **Payload** — field apa yang dibawa event ini
4. **Siapa yang menerima** — satu socket (`socket.emit`), semua di room (`io.to(quizId).emit`), atau spectator (`io.to('spectator:'+quizId).emit`)
5. **Perlu auth?** — apakah handler perlu verifikasi token/session sebelum proses

## Langkah Implementasi

### 1. Server side — `pages/api/socket.ts`

Cari blok `io.on('connection', (socket) => {` di `pages/api/socket.ts`.
Tambah handler di dalam blok tersebut, di posisi yang logis (kelompokkan dengan event sejenis).

**Template client → server:**

```typescript
socket.on('<event-name>', async (payload: { quizId: string /* field lain */ }) => {
  try {
    const { quizId } = payload

    // Auth check jika diperlukan
    const token = await getToken({ req: socket.request as any })
    if (!token) {
      socket.emit('error', { message: 'Tidak terautentikasi' })
      return
    }

    const room = await getRoom(quizId)
    if (!room) {
      socket.emit('error', { message: 'Room tidak ditemukan' })
      return
    }

    // TODO: logika handler

    // Broadcast ke room
    io.to(quizId).emit('<response-event>', {
      /* payload response */
    })
  } catch (err) {
    console.error('[socket:<event-name>] error:', err)
    socket.emit('error', { message: 'Terjadi kesalahan server' })
  }
})
```

**Template server → client** (emit dari handler event lain atau timer):

```typescript
// Di dalam handler yang relevan, atau interval/timeout:
io.to(quizId).emit('<event-name>', {
  // payload
})
// atau hanya ke satu socket:
socket.emit('<event-name>', {
  // payload
})
```

### 2. Client side — hook atau komponen

Tentukan dulu di mana event ini akan dikonsumsi. Cek apakah sudah ada hook Socket.io yang relevan (misal: `hooks/useSocket.ts`, `hooks/useQuizSocket.ts`). Jika ada, tambah di sana. Jika belum ada hook untuk fitur ini, buat inline di komponen.

**Template listener di hook:**

```typescript
useEffect(() => {
  if (!socket) return

  const handler = (payload: { /* tipe payload */ }) => {
    // update state
  }

  socket.on('<event-name>', handler)

  return () => {
    socket.off('<event-name>', handler) // WAJIB cleanup
  }
}, [socket])
```

**Template emitter di komponen:**

```typescript
const handle<Action> = () => {
  if (!socket) return
  socket.emit('<event-name>', {
    quizId,
    // field lain
  })
}
```

### 3. Tambah TypeScript type (opsional tapi dianjurkan)

Jika ada file types/socket.ts atau types/events.ts, tambah interface payload:

```typescript
export interface <EventName>Payload {
  quizId: string
  // field lain
}
```

### 4. Konfirmasi ke user

Tampilkan ringkasan:

- Nama event yang ditambah (server dan client)
- Lokasi kode yang dimodifikasi
- Cara test manual: buka dua tab browser, trigger event dari satu tab, cek propagasi ke tab lain

## Aturan

- **Selalu gunakan kebab-case** untuk nama event (konsisten dengan pola yang ada: `new-question`, `quiz-finished`, `update-scores`)
- **Selalu cleanup listener** dengan `socket.off()` di return dari `useEffect` — memory leak jika tidak dibersihkan
- Error dari server selalu via `socket.emit('error', { message: '...' })` — bukan throw
- Jangan tambah event baru di luar blok `io.on('connection', ...)` di socket.ts
