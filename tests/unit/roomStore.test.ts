import { describe, it, expect, vi, beforeEach } from 'vitest'

const { fakeStore } = vi.hoisted(() => ({ fakeStore: new Map<string, string>() }))

vi.mock('@/lib/redis', async () => {
  const { createFakeRedis } = await import('../helpers/fakeRedis')
  return { default: createFakeRedis(fakeStore) }
})

import {
  getOrCreateRoom,
  getRoom,
  updateRoom,
  updateOrCreateRoom,
  deleteRoom,
  deleteRoomIfEmpty,
} from '@/lib/roomStore'

const player = (id: string) => ({ id, name: `Pemain ${id}` })

beforeEach(() => {
  fakeStore.clear()
})

describe('roomStore — update atomik', () => {
  it('tidak kehilangan update saat 30 pemain join bersamaan', async () => {
    await getOrCreateRoom('quiz1')

    await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        updateRoom('quiz1', (r) => {
          r.players.push(player(`s${i}`))
        })
      )
    )

    const room = await getRoom('quiz1')
    const ids = room?.players.map((p) => p.id).sort()
    expect(ids).toHaveLength(30)
    expect(new Set(ids).size).toBe(30)
  })

  it('pembuatan room bersamaan tidak menimpa pemain yang sudah join', async () => {
    await Promise.all([
      getOrCreateRoom('quiz2').then(() =>
        updateRoom('quiz2', (r) => {
          r.players.push(player('a'))
        })
      ),
      getOrCreateRoom('quiz2').then(() =>
        updateRoom('quiz2', (r) => {
          r.players.push(player('b'))
        })
      ),
    ])

    const room = await getRoom('quiz2')
    expect(room?.players.map((p) => p.id).sort()).toEqual(['a', 'b'])
  })

  it('mengembalikan null untuk room yang tidak ada dan tidak membuat room baru', async () => {
    const result = await updateRoom('tidakAda', (r) => {
      r.quizEnded = true
    })

    expect(result).toBeNull()
    expect(await getRoom('tidakAda')).toBeNull()
  })

  it('menerima room format lama (tanpa revisi) lalu menaikkan revisinya', async () => {
    fakeStore.set(
      'room:legacy',
      JSON.stringify({ players: [], currentQuestionIndex: -1, scores: {}, quizEnded: false })
    )

    const updated = await updateRoom('legacy', (r) => {
      r.players.push(player('lama'))
    })

    expect(updated?.players.map((p) => p.id)).toEqual(['lama'])
    expect((await getRoom('legacy'))?.players.map((p) => p.id)).toEqual(['lama'])
    expect(fakeStore.has('room:legacy:rev')).toBe(true)
  })
})

describe('roomStore — updateOrCreateRoom', () => {
  it('membuat room yang belum ada lalu menerapkan updater', async () => {
    const room = await updateOrCreateRoom('baru', (r) => {
      r.players.push(player('x'))
    })

    expect(room?.players.map((p) => p.id)).toEqual(['x'])
    expect((await getRoom('baru'))?.players.map((p) => p.id)).toEqual(['x'])
  })
})

describe('roomStore — hapus', () => {
  it('deleteRoomIfEmpty menghapus room kosong', async () => {
    await getOrCreateRoom('kosong')

    expect(await deleteRoomIfEmpty('kosong')).toBe(true)
    expect(await getRoom('kosong')).toBeNull()
  })

  it('deleteRoomIfEmpty tidak menghapus room yang masih punya pemain', async () => {
    await getOrCreateRoom('ada')
    await updateRoom('ada', (r) => {
      r.players.push(player('p1'))
    })

    expect(await deleteRoomIfEmpty('ada')).toBe(false)
    expect((await getRoom('ada'))?.players).toHaveLength(1)
  })

  it('pemain yang join bersamaan dengan penghapusan room kosong tidak hilang diam-diam', async () => {
    await getOrCreateRoom('race')

    const [joined] = await Promise.all([
      updateRoom('race', (r) => {
        r.players.push(player('telat'))
      }),
      deleteRoomIfEmpty('race'),
    ])

    // Kalau join berhasil (room masih ada saat ditulis), pemainnya wajib tersimpan.
    if (joined) {
      expect((await getRoom('race'))?.players.map((p) => p.id)).toEqual(['telat'])
    }
  })

  it('deleteRoom menghapus room beserta revisinya', async () => {
    await getOrCreateRoom('hapus')
    await deleteRoom('hapus')

    expect(await getRoom('hapus')).toBeNull()
    expect(fakeStore.has('room:hapus:rev')).toBe(false)
  })
})
