/**
 * Fake Redis untuk test: meniru perilaku @upstash/redis yang dipakai lib/roomStore.ts.
 *
 * - Setiap operasi menyerahkan giliran ke event loop (`setImmediate`) sebelum
 *   membaca/menulis. Ini memodelkan latensi jaringan dan membuat race
 *   read-modify-write bisa benar-benar terjadi di test.
 * - `get`/`mget` melakukan auto-deserialize JSON seperti klien Upstash.
 * - `eval` menjalankan logika script Lua milik roomStore secara sinkron
 *   (satu blok tanpa `await` di dalamnya), sehingga atomik seperti Redis.
 *   Logika di `runScript` adalah cermin JS dari script Lua di roomStore.ts.
 */

type Store = Map<string, string>

const tick = () => new Promise<void>((resolve) => setImmediate(resolve))

function deserialize(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

function runScript(script: string, keys: string[], args: string[], store: Store): number {
  const marker = script.split('\n')[0]
  const roomKey = keys[0]
  const revKey = keys[1]
  const currentRev = () => store.get(revKey) ?? ''

  if (marker.includes('roomStore:cas')) {
    if (!store.has(roomKey)) return -1
    if (currentRev() !== args[0]) return 0
    store.set(roomKey, args[1])
    store.set(revKey, args[3])
    return 1
  }
  if (marker.includes('roomStore:create')) {
    if (store.has(roomKey)) return 0
    store.set(roomKey, args[0])
    store.set(revKey, args[2])
    return 1
  }
  if (marker.includes('roomStore:delete')) {
    if (currentRev() !== args[0]) return 0
    store.delete(roomKey)
    store.delete(revKey)
    return 1
  }
  throw new Error(`fakeRedis: script tidak dikenal: ${marker}`)
}

export function createFakeRedis(store: Store = new Map<string, string>()) {
  const sets = new Map<string, Set<string>>()

  return {
    async sadd(key: string, ...members: string[]) {
      await tick()
      const set = sets.get(key) ?? new Set<string>()
      for (const member of members) set.add(member)
      sets.set(key, set)
      return members.length
    },
    async smembers(key: string) {
      await tick()
      return [...(sets.get(key) ?? [])]
    },
    async srem(key: string, ...members: string[]) {
      await tick()
      let removed = 0
      for (const member of members) if (sets.get(key)?.delete(member)) removed++
      return removed
    },
    async expire() {
      await tick()
      return 1
    },
    async get(key: string) {
      await tick()
      const raw = store.get(key)
      return raw === undefined ? null : deserialize(raw)
    },
    async mget(...keys: string[]) {
      await tick()
      return keys.map((key) => {
        const raw = store.get(key)
        return raw === undefined ? null : deserialize(raw)
      })
    },
    async set(key: string, value: unknown, opts?: { nx?: boolean; ex?: number }) {
      await tick()
      if (opts?.nx && store.has(key)) return null
      store.set(key, typeof value === 'string' ? value : JSON.stringify(value))
      return 'OK'
    },
    async del(...keys: string[]) {
      await tick()
      let removed = 0
      for (const key of keys) if (store.delete(key)) removed++
      return removed
    },
    async eval(script: string, keys: string[], args: string[]) {
      await tick()
      return runScript(script, keys, args, store)
    },
  }
}
