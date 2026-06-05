/**
 * roomStore — abstraction layer for quiz room state backed by Redis.
 *
 * Each quiz room is stored as a single JSON value at key `room:<quizId>`.
 * TTL is set to 2 hours so abandoned rooms are cleaned up automatically.
 *
 * Using JSON serialisation keeps the code simple and avoids Redis hash-field
 * complexity for an object with nested arrays.
 */

import redis from './redis'

const TTL_SECONDS = 60 * 60 * 2 // 2 hours

export type Player = { id: string; name: string; userId?: string }
export type Scores = Record<string, number>

export type Room = {
  players: Player[]
  currentQuestionIndex: number
  scores: Scores
  quizEnded: boolean
  matchId?: string
  timePerQuestion?: number
}

const key = (quizId: string) => `room:${quizId}`

// ── Read ──────────────────────────────────────────────────────────────────────

export async function getRoom(quizId: string): Promise<Room | null> {
  const raw = await redis.get(key(quizId))
  if (!raw) return null
  try {
    return JSON.parse(raw) as Room
  } catch {
    return null
  }
}

// ── Write ─────────────────────────────────────────────────────────────────────

export async function setRoom(quizId: string, room: Room): Promise<void> {
  // EX sets an expiry — room auto-deletes after TTL_SECONDS with no activity
  await redis.set(key(quizId), JSON.stringify(room), 'EX', TTL_SECONDS)
}

export async function deleteRoom(quizId: string): Promise<void> {
  await redis.del(key(quizId))
}

// ── Convenience helpers ───────────────────────────────────────────────────────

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
