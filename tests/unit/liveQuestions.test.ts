import { describe, it, expect, vi, beforeEach } from 'vitest'

const { fakeRedisStore } = vi.hoisted(() => ({ fakeRedisStore: new Map<string, string>() }))
vi.mock('@/lib/redis', async () => {
  const { createFakeRedis } = await import('../helpers/fakeRedis')
  return { default: createFakeRedis(fakeRedisStore) }
})

import { isHeldByLiveSession, registerLiveSession } from '@/lib/liveQuestions'
import { deleteRoom, updateOrCreateRoom, type Room, type RoomQuestion } from '@/lib/roomStore'

async function goLive(roomId: string, ids: string[], change: (r: Room) => void = () => {}) {
  await updateOrCreateRoom(roomId, (r) => {
    r.sessionId = 's1'
    r.currentQuestionIndex = 0
    r.questionDeadline = Date.now() + 30_000
    r.questions = ids.map((id) => ({ id }) as RoomQuestion)
    change(r)
  })
  await registerLiveSession(roomId, 's1')
}

// Setiap test memakai id soal sendiri, jadi sisa sesi test lain tidak berpengaruh
describe('isHeldByLiveSession', () => {
  beforeEach(() => fakeRedisStore.clear())

  it('bebas kalau tidak ada sesi live', async () => {
    await expect(isHeldByLiveSession(['a'])).resolves.toBe(false)
  })

  it('menahan soal yang terbuka dan yang akan muncul, bukan yang sudah berakhir', async () => {
    await goLive('r-index', ['b0', 'b1', 'b2'], (r) => {
      r.currentQuestionIndex = 1
    })

    await expect(isHeldByLiveSession(['b0'])).resolves.toBe(false)
    await expect(isHeldByLiveSession(['b1'])).resolves.toBe(true)
    await expect(isHeldByLiveSession(['b0', 'b2'])).resolves.toBe(true)
  })

  it('bebas setelah kuis selesai', async () => {
    await goLive('r-ended', ['c'], (r) => {
      r.quizEnded = true
    })

    await expect(isHeldByLiveSession(['c'])).resolves.toBe(false)
  })

  it('bebas setelah room hilang', async () => {
    await goLive('r-gone', ['d'])
    await deleteRoom('r-gone')

    await expect(isHeldByLiveSession(['d'])).resolves.toBe(false)
  })

  it('sesi lama tidak menahan lewat room baru dengan id yang sama', async () => {
    await goLive('r-reused', ['e'])
    await deleteRoom('r-reused')
    await updateOrCreateRoom('r-reused', (r) => {
      r.sessionId = 's2'
      r.currentQuestionIndex = 0
      r.questions = [{ id: 'e' } as RoomQuestion]
    })

    await expect(isHeldByLiveSession(['e'])).resolves.toBe(false)
  })

  it('room yang timernya hilang tidak menahan selamanya', async () => {
    await goLive('r-stale', ['f'], (r) => {
      r.questionDeadline = Date.now() - 5 * 60_000
    })

    await expect(isHeldByLiveSession(['f'])).resolves.toBe(false)
  })

  it('tetap menahan sesaat setelah batas waktu, sebelum soal ditutup', async () => {
    await goLive('r-grace', ['g'], (r) => {
      r.questionDeadline = Date.now() - 1000
    })

    await expect(isHeldByLiveSession(['g'])).resolves.toBe(true)
  })

  it('room id yang memuat tanda | tetap terbaca', async () => {
    await goLive('r|pipa', ['h'])

    await expect(isHeldByLiveSession(['h'])).resolves.toBe(true)
  })
})
