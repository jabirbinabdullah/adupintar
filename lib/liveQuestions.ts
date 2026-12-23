/**
 * Menahan kunci jawaban di luar sesi live: selama suatu soal belum berakhir di
 * sesi live mana pun, mode solo dan duel tidak boleh membukanya.
 *
 * Daftar sesi disimpan sebagai set `roomId|sessionId`. Anggota memuat sessionId
 * supaya membersihkan sesi lama tidak pernah menghapus sesi baru di room yang sama.
 */

import redis from './redis'
import { getRoom } from './roomStore'

const KEY = 'live-sessions'
const TTL_SECONDS = 60 * 60 * 2 // sama dengan umur room

// Soal ditutup beberapa detik setelah batas waktunya. Lewat jauh dari itu berarti
// timernya hilang (mis. server restart) — room seperti itu tidak boleh mengunci terus.
const STALE_AFTER_MS = 60_000

export const QUESTION_HELD_MESSAGE =
  'Soal ini sedang dipakai di kuis live. Coba lagi setelah sesi live selesai.'

export class QuestionHeldError extends Error {
  constructor() {
    super(QUESTION_HELD_MESSAGE)
  }
}

export async function registerLiveSession(roomId: string, sessionId: string): Promise<void> {
  await redis.sadd(KEY, `${roomId}|${sessionId}`)
  await redis.expire(KEY, TTL_SECONDS)
}

async function sessionHolds(member: string, wanted: Set<string>): Promise<boolean> {
  const separator = member.lastIndexOf('|')
  const room = await getRoom(member.slice(0, separator))

  if (!room?.questions || room.quizEnded || room.sessionId !== member.slice(separator + 1)) {
    await redis.srem(KEY, member)
    return false
  }
  if (room.questionDeadline && Date.now() > room.questionDeadline + STALE_AFTER_MS) return false

  // Soal yang sedang terbuka dan yang belum muncul
  return room.questions.slice(room.currentQuestionIndex).some((q) => wanted.has(q.id))
}

export async function isHeldByLiveSession(questionIds: string[]): Promise<boolean> {
  const members = await redis.smembers(KEY)
  if (members.length === 0) return false

  const wanted = new Set(questionIds)
  const held = await Promise.all(members.map((member) => sessionHolds(member, wanted)))
  return held.some(Boolean)
}
