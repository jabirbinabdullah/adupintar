/**
 * roomStore -- abstraction layer for quiz room state backed by Redis.
 *
 * Each quiz room is stored as a single JSON value at key `room:<quizId>`.
 * TTL is set to 2 hours so abandoned rooms are cleaned up automatically.
 *
 * Menggunakan @upstash/redis (HTTP/REST) -- cocok untuk Vercel serverless.
 */

import redis from './redis'

const TTL_SECONDS = 60 * 60 * 2 // 2 hours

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
  answeredInCurrent?: string[] // socketId yang sudah menjawab soal saat ini
  spectators?: Spectator[]
  hostSocketId?: string // socket.id pemain pertama yang join — divalidasi server-side
  questionDeadline?: number // epoch ms — batas waktu jawab soal saat ini, ditegakkan server
}

const key = (quizId: string) => `room:${quizId}`

// -- Read ---------------------------------------------------------------------

export async function getRoom(quizId: string): Promise<Room | null> {
  const raw = await redis.get<string>(key(quizId))
  if (!raw) return null
  try {
    return (typeof raw === 'string' ? JSON.parse(raw) : raw) as Room
  } catch {
    return null
  }
}

// -- Write --------------------------------------------------------------------

export async function setRoom(quizId: string, room: Room): Promise<void> {
  await redis.set(key(quizId), JSON.stringify(room), { ex: TTL_SECONDS })
}

export async function deleteRoom(quizId: string): Promise<void> {
  await redis.del(key(quizId))
}

// -- Convenience helpers ------------------------------------------------------

export async function getOrCreateRoom(quizId: string): Promise<Room> {
  const existing = await getRoom(quizId)
  if (existing) return existing
  const fresh: Room = { players: [], currentQuestionIndex: -1, scores: {}, quizEnded: false }
  await setRoom(quizId, fresh)
  return fresh
}

export async function updateRoom(
  quizId: string,
  updater: (room: Room) => Room | void
): Promise<Room | null> {
  const room = await getRoom(quizId)
  if (!room) return null
  const updated = updater(room) ?? room
  await setRoom(quizId, updated)
  return updated
}
