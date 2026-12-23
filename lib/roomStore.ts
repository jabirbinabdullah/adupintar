/**
 * roomStore -- abstraction layer for quiz room state backed by Redis.
 *
 * Each quiz room is stored as a single JSON value at key `room:<quizId>`.
 * Setiap penulisan juga memperbarui token revisi di key `room:<quizId>:rev`.
 * TTL is set to 2 hours so abandoned rooms are cleaned up automatically.
 *
 * Update dilakukan dengan compare-and-set (CAS) lewat script Lua: baca room
 * beserta revisinya, jalankan updater di memori, lalu tulis hanya jika revisi
 * di Redis masih sama. Kalau ada penulis lain di tengah jalan, updater
 * dijalankan ulang dengan data terbaru. Dengan begitu dua event yang nyaris
 * bersamaan tidak saling menimpa (lost update).
 *
 * Menggunakan @upstash/redis (HTTP/REST) -- cocok untuk Vercel serverless.
 */

import { randomUUID } from 'crypto'
import redis from './redis'

const TTL_SECONDS = 60 * 60 * 2 // 2 hours
const MAX_ATTEMPTS = 25

export type Player = {
  id: string
  name: string
  userId?: string
  assessmentAttemptId?: string // AssessmentAttempt milik pemain ini, kalau room ini sesi ujian live
}
export type Spectator = { id: string; userId?: string; name?: string }
export type Scores = Record<string, number>

// Soal yang tersimpan di room state (jawaban disertakan untuk penilaian server-side)
export type RoomQuestion = {
  id: string
  content: string
  type: 'MULTIPLE_CHOICE' | 'TRUE_FALSE'
  options: string[]
  correctAnswer: string // "0"-"3" MC, "0"/"1" T/F
  points: number
  imageUrl: string | null
  explanation: string | null
  difficulty: 'EASY' | 'MEDIUM' | 'HARD'
  timeLimit: number // detik: EASY=10, MEDIUM=15, HARD=25
}

// Jawaban untuk soal yang masih terbuka di kuis biasa/turnamen. Baru dinilai,
// disimpan, dan dikabarkan saat soal ditutup — supaya tidak ada yang tahu benar
// atau salahnya selagi soal masih bisa dijawab.
export type PendingAnswer = { userId?: string; isCorrect: boolean; timeSpent: number | null }

export type Room = {
  players: Player[]
  currentQuestionIndex: number
  scores: Scores
  quizEnded: boolean
  matchId?: string
  competitionId?: string
  quizId?: string // Quiz.id asli — beda dari room key kalau room ini match turnamen (key = Match.id)
  assessmentId?: string // di-set kalau room ini sesi ujian live (key = Assessment.id), bukan kuis biasa
  timePerQuestion?: number
  questions?: RoomQuestion[] // dimuat saat start-quiz dari DB
  sessionId?: string // id sesi kuis — membatasi klaim jawaban supaya tidak terbawa ke sesi berikutnya
  pendingAnswers?: Record<string, PendingAnswer> // kunci: userId, atau socket.id untuk pemain anonim
  spectators?: Spectator[]
  hostSocketId?: string // socket.id pemain pertama yang join — divalidasi server-side
  questionDeadline?: number // epoch ms — batas waktu jawab soal saat ini, ditegakkan server
}

const key = (quizId: string) => `room:${quizId}`
const revKey = (quizId: string) => `room:${quizId}:rev`
const newRev = () => `rv_${randomUUID()}`

// Script Lua dijalankan atomik di Redis. Baris pertama adalah penanda nama script.
// Revisi room yang belum punya key :rev (format lama) dianggap string kosong.

// KEYS: room, rev | ARGV: expectedRev, roomJson, ttl, newRev
// Balik: 1 = tertulis, 0 = konflik (revisi berubah), -1 = room tidak ada
const CAS_SCRIPT = `-- roomStore:cas
if redis.call('EXISTS', KEYS[1]) == 0 then return -1 end
local cur = redis.call('GET', KEYS[2])
if not cur then cur = '' end
if cur ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
redis.call('SET', KEYS[2], ARGV[4], 'EX', ARGV[3])
return 1`

// KEYS: room, rev | ARGV: roomJson, ttl, newRev
// Balik: 1 = dibuat, 0 = sudah ada
const CREATE_SCRIPT = `-- roomStore:create
if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
redis.call('SET', KEYS[2], ARGV[3], 'EX', ARGV[2])
return 1`

// KEYS: room, rev | ARGV: expectedRev
// Balik: 1 = dihapus, 0 = revisi berubah (penulis lain sudah masuk)
const DELETE_SCRIPT = `-- roomStore:delete
local cur = redis.call('GET', KEYS[2])
if not cur then cur = '' end
if cur ~= ARGV[1] then return 0 end
redis.call('DEL', KEYS[1], KEYS[2])
return 1`

// -- Internal -----------------------------------------------------------------

type Snapshot = { room: Room; rev: string }

function parseRoom(raw: unknown): Room | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as Room
    } catch {
      return null
    }
  }
  return raw as Room
}

// mget: room dan revisinya dibaca dalam satu perintah (snapshot konsisten)
async function readSnapshot(quizId: string): Promise<Snapshot | null> {
  const [raw, rev] = await redis.mget<[unknown, unknown]>(key(quizId), revKey(quizId))
  const room = parseRoom(raw)
  if (!room) return null
  return { room, rev: typeof rev === 'string' ? rev : '' }
}

// Jeda kecil acak supaya penulis yang konflik tidak langsung bentrok lagi
const backoff = (attempt: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, Math.random() * 10 * attempt))

// -- Read ---------------------------------------------------------------------

export async function getRoom(quizId: string): Promise<Room | null> {
  return (await readSnapshot(quizId))?.room ?? null
}

// -- Write --------------------------------------------------------------------

export async function deleteRoom(quizId: string): Promise<void> {
  await redis.del(key(quizId), revKey(quizId))
}

// -- Convenience helpers ------------------------------------------------------

export async function getOrCreateRoom(quizId: string): Promise<Room> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const existing = await getRoom(quizId)
    if (existing) return existing

    const fresh: Room = { players: [], currentQuestionIndex: -1, scores: {}, quizEnded: false }
    const created = await redis.eval<[string, number, string], number>(
      CREATE_SCRIPT,
      [key(quizId), revKey(quizId)],
      [JSON.stringify(fresh), TTL_SECONDS, newRev()]
    )
    if (created === 1) return fresh
    await backoff(attempt)
  }
  throw new Error(`getOrCreateRoom: gagal membuat room ${quizId} setelah ${MAX_ATTEMPTS} percobaan`)
}

/**
 * Ubah room secara atomik. `updater` HARUS murni (hanya memodifikasi argumennya):
 * saat terjadi konflik, updater dijalankan ulang dengan data terbaru.
 * Balik `null` kalau room tidak ada.
 */
export async function updateRoom(
  quizId: string,
  updater: (room: Room) => Room | void
): Promise<Room | null> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const snap = await readSnapshot(quizId)
    if (!snap) return null

    const updated = updater(snap.room) ?? snap.room
    const result = await redis.eval<[string, string, number, string], number>(
      CAS_SCRIPT,
      [key(quizId), revKey(quizId)],
      [snap.rev, JSON.stringify(updated), TTL_SECONDS, newRev()]
    )
    if (result === 1) return updated
    if (result === -1) return null
    await backoff(attempt)
  }
  throw new Error(`updateRoom: konflik berulang untuk room ${quizId} (${MAX_ATTEMPTS} percobaan)`)
}

/**
 * Hapus room hanya jika masih kosong saat penghapusan dilakukan. Kalau ada
 * pemain yang join di antara pengecekan dan penghapusan, room dibiarkan.
 * Balik `true` kalau room benar-benar dihapus.
 */
export async function deleteRoomIfEmpty(quizId: string): Promise<boolean> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const snap = await readSnapshot(quizId)
    if (!snap || snap.room.players.length > 0) return false

    const deleted = await redis.eval<[string], number>(
      DELETE_SCRIPT,
      [key(quizId), revKey(quizId)],
      [snap.rev]
    )
    if (deleted === 1) return true
    await backoff(attempt)
  }
  throw new Error(`deleteRoomIfEmpty: konflik berulang untuk room ${quizId}`)
}

/**
 * Pastikan room ada lalu ubah secara atomik. Kalau room dihapus di antara
 * pembuatan dan penulisan (mis. disconnect pemain terakhir yang bersamaan dengan
 * join), room dibuat ulang dan penulisan dicoba lagi. Tanpa ini join bisa
 * diam-diam gagal. Balik `null` hanya kalau room terus hilang.
 */
export async function updateOrCreateRoom(
  quizId: string,
  updater: (room: Room) => Room | void
): Promise<Room | null> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    await getOrCreateRoom(quizId)
    const room = await updateRoom(quizId, updater)
    if (room) return room
  }
  return null
}
