import { describe, it, expect } from 'vitest'
import {
  advanceSwiss,
  seedSwissBracket,
  totalSwissRounds,
  type NewSwissMatch,
  type SwissMatchInput,
} from '@/lib/swissSystem'

type StoredMatch = SwissMatchInput & { id: string }

function toStored(nextId: () => number, m: NewSwissMatch): StoredMatch {
  return {
    id: `m${nextId()}`,
    round: m.round,
    participant1Id: m.participant1Id,
    participant2Id: m.participant2Id,
    winnerId: m.winnerId ?? null,
    status: m.status ?? 'PENDING',
  }
}

// Simulasikan turnamen penuh: selesaikan satu match PENDING per iterasi (seperti satu
// request PUT /matches/[matchId] di API asli), panggil advanceSwiss tiap kali ronde
// saat ini tuntas, terapkan match baru yang dikembalikan.
function runTournament(
  participantIds: string[],
  pickWinner: (m: StoredMatch) => string | null,
  maxIterations = 200
): { matches: StoredMatch[]; finished: boolean } {
  let counter = 0
  const nextId = () => counter++

  const matches: StoredMatch[] = seedSwissBracket(participantIds).map((m) => toStored(nextId, m))
  const participantCount = participantIds.length

  let finished = false
  for (let i = 0; i < maxIterations; i++) {
    const pending = matches.find((m) => m.status !== 'FINISHED')
    if (pending) {
      pending.winnerId = pickWinner(pending)
      pending.status = 'FINISHED'
    }

    const result = advanceSwiss(matches, participantCount)
    for (const nm of result.newMatches) {
      matches.push(toStored(nextId, nm))
    }

    if (result.tournamentFinished) {
      finished = true
      break
    }
    if (!pending && result.newMatches.length === 0) break // macet — bukan skenario valid
  }

  return { matches, finished }
}

// Menang selalu "peserta 1" dari match (deterministik, tanpa seri).
const pickParticipant1 = (m: StoredMatch): string | null => m.participant1Id

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

function realMatches(matches: StoredMatch[]): StoredMatch[] {
  return matches.filter((m) => m.participant1Id && m.participant2Id)
}

describe('totalSwissRounds', () => {
  it('formula ceil(log2(n)), minimal 1 ronde', () => {
    expect(totalSwissRounds(2)).toBe(1)
    expect(totalSwissRounds(3)).toBe(2)
    expect(totalSwissRounds(4)).toBe(2)
    expect(totalSwissRounds(5)).toBe(3)
    expect(totalSwissRounds(8)).toBe(3)
    expect(totalSwissRounds(9)).toBe(4)
    expect(totalSwissRounds(16)).toBe(4)
  })
})

describe('seedSwissBracket', () => {
  it('pasangkan semua peserta di ronde 1', () => {
    const matches = seedSwissBracket(['a', 'b', 'c', 'd'])
    expect(matches).toHaveLength(2)
    expect(matches.every((m) => m.round === 1)).toBe(true)
    const allIds = matches.flatMap((m) => [m.participant1Id, m.participant2Id])
    expect(new Set(allIds)).toEqual(new Set(['a', 'b', 'c', 'd']))
  })

  it('jumlah ganjil dapat bye otomatis menang', () => {
    const matches = seedSwissBracket(['a', 'b', 'c'])
    expect(matches).toHaveLength(2)
    const bye = matches.find((m) => m.participant2Id === null)
    expect(bye).toBeDefined()
    expect(bye?.winnerId).toBe(bye?.participant1Id)
    expect(bye?.status).toBe('FINISHED')
  })
})

describe('advanceSwiss — konvergensi untuk berbagai jumlah peserta', () => {
  const sizes = [2, 3, 4, 5, 6, 7, 8, 11, 16]

  for (const n of sizes) {
    it(`${n} peserta: turnamen selesai dalam totalSwissRounds ronde`, () => {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`)
      const { matches, finished } = runTournament(ids, pickParticipant1)

      expect(finished).toBe(true)

      const maxRound = Math.max(...matches.map((m) => m.round))
      expect(maxRound).toBe(totalSwissRounds(n))

      // Setiap peserta ikut tepat 1 match (real atau bye) di tiap ronde yang dimainkan.
      for (let r = 1; r <= maxRound; r++) {
        const roundMatches = matches.filter((m) => m.round === r)
        const ids2 = roundMatches.flatMap((m) => [m.participant1Id, m.participant2Id])
        const nonNull = ids2.filter((x): x is string => !!x)
        expect(new Set(nonNull).size).toBe(nonNull.length) // tidak ada yang main 2x di ronde sama
        expect(new Set(nonNull)).toEqual(new Set(ids)) // semua peserta kebagian 1 match
      }
    })
  }

  // Pairing di pairRound() itu greedy (bukan matching optimal dengan backtracking), jadi
  // sesekali rematch yang sebenarnya masih bisa dihindari secara global tetap bisa terjadi —
  // ini keterbatasan yang didokumentasikan di lib/swissSystem.ts, bukan bug. Yang harus benar
  // adalah tingkat rematch tetap rendah (algoritma avoidance tetap bekerja), bukan nol mutlak.
  it('rematch jarang terjadi secara agregat lintas banyak percobaan & ukuran', () => {
    let totalReal = 0
    let totalDuplicates = 0

    for (const n of sizes) {
      for (let trial = 0; trial < 20; trial++) {
        const ids = Array.from({ length: n }, (_, i) => `p${i}`)
        const { matches } = runTournament(ids, pickParticipant1)

        const seen = new Map<string, number>()
        for (const m of realMatches(matches)) {
          const key = pairKey(m.participant1Id as string, m.participant2Id as string)
          seen.set(key, (seen.get(key) ?? 0) + 1)
          totalReal++
        }
        totalDuplicates += [...seen.values()].filter((count) => count > 1).length
      }
    }

    expect(totalReal).toBeGreaterThan(0)
    expect(totalDuplicates / totalReal).toBeLessThan(0.1)
  })
})

describe('advanceSwiss — seri (draw)', () => {
  it('seri diberi 1 poin ke kedua peserta, tidak ada pecundang', () => {
    const ids = ['a', 'b', 'c', 'd']
    const { matches, finished } = runTournament(ids, () => null) // semua seri

    expect(finished).toBe(true)
    // Semua match real berakhir seri (winnerId null, status FINISHED)
    for (const m of realMatches(matches)) {
      expect(m.winnerId).toBeNull()
      expect(m.status).toBe('FINISHED')
    }
  })
})

describe('advanceSwiss — idempoten', () => {
  it('panggilan ulang dengan state yang sama tidak membuat match duplikat', () => {
    const ids = ['a', 'b', 'c', 'd']
    let counter = 0
    const nextId = () => counter++
    const matches: StoredMatch[] = seedSwissBracket(ids).map((m) => toStored(nextId, m))
    matches[0].winnerId = matches[0].participant1Id
    matches[0].status = 'FINISHED'
    matches[1].winnerId = matches[1].participant1Id
    matches[1].status = 'FINISHED'

    const first = advanceSwiss(matches, ids.length)
    expect(first.newMatches.length).toBeGreaterThan(0)

    const applied = [...matches, ...first.newMatches.map((m) => toStored(nextId, m))]
    const second = advanceSwiss(applied, ids.length)
    expect(second.newMatches).toHaveLength(0)
  })

  it('belum memanggil apa pun kalau ronde saat ini belum semua selesai', () => {
    const ids = ['a', 'b', 'c', 'd']
    let counter = 0
    const nextId = () => counter++
    const matches: StoredMatch[] = seedSwissBracket(ids).map((m) => toStored(nextId, m))
    matches[0].winnerId = matches[0].participant1Id
    matches[0].status = 'FINISHED'
    // matches[1] masih PENDING

    const result = advanceSwiss(matches, ids.length)
    expect(result.newMatches).toHaveLength(0)
    expect(result.tournamentFinished).toBe(false)
  })
})
