import { describe, it, expect } from 'vitest'
import {
  advanceDoubleElimination,
  seedDoubleEliminationBracket,
  type BracketMatchInput,
  type NewBracketMatch,
} from '@/lib/doubleElimination'

type StoredMatch = BracketMatchInput & { id: string }

function toStored(nextId: () => number, m: NewBracketMatch): StoredMatch {
  return {
    id: `m${nextId()}`,
    round: m.round,
    bracket: m.bracket,
    participant1Id: m.participant1Id,
    participant2Id: m.participant2Id,
    winnerId: m.winnerId ?? null,
    status: m.status ?? 'PENDING',
  }
}

// Simulasikan turnamen penuh: selesaikan satu match PENDING per iterasi (seperti satu
// request PUT /matches/[matchId] di API asli), panggil advanceDoubleElimination tiap kali,
// terapkan match baru yang dikembalikan. pickWinner menentukan siapa menang tiap match nyata.
function runTournament(
  participantIds: string[],
  pickWinner: (m: StoredMatch) => string,
  maxIterations = 500
): { matches: StoredMatch[]; championId: string | null } {
  let counter = 0
  const nextId = () => counter++

  const matches: StoredMatch[] = seedDoubleEliminationBracket(participantIds).map((m) =>
    toStored(nextId, m)
  )

  let championId: string | null = null
  for (let i = 0; i < maxIterations; i++) {
    const pending = matches.find((m) => m.status !== 'FINISHED')
    if (pending) {
      pending.winnerId = pickWinner(pending)
      pending.status = 'FINISHED'
    }

    const result = advanceDoubleElimination(matches)
    for (const nm of result.newMatches) {
      matches.push(toStored(nextId, nm))
    }

    if (result.tournamentFinished) {
      championId = result.championId
      break
    }
    if (!pending && result.newMatches.length === 0) break // macet — bukan skenario valid
  }

  return { matches, championId }
}

// Menang selalu "peserta 1" dari match (deterministik, cukup untuk uji konvergensi umum).
const pickParticipant1 = (m: StoredMatch): string => m.participant1Id as string

function lossCounts(matches: StoredMatch[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const m of matches) {
    if (m.status !== 'FINISHED' || !m.winnerId) continue
    const loser =
      m.participant1Id && m.participant2Id
        ? m.winnerId === m.participant1Id
          ? m.participant2Id
          : m.participant1Id
        : null
    if (loser) counts[loser] = (counts[loser] ?? 0) + 1
  }
  return counts
}

describe('seedDoubleEliminationBracket', () => {
  it('pasangkan semua peserta di winners bracket ronde 1', () => {
    const matches = seedDoubleEliminationBracket(['a', 'b', 'c', 'd'])
    expect(matches).toHaveLength(2)
    expect(matches.every((m) => m.round === 1 && m.bracket === 'WINNERS')).toBe(true)
    const allIds = matches.flatMap((m) => [m.participant1Id, m.participant2Id])
    expect(new Set(allIds)).toEqual(new Set(['a', 'b', 'c', 'd']))
  })

  it('jumlah ganjil dapat bye otomatis menang', () => {
    const matches = seedDoubleEliminationBracket(['a', 'b', 'c'])
    expect(matches).toHaveLength(2)
    const bye = matches.find((m) => m.participant2Id === null)
    expect(bye).toBeDefined()
    expect(bye?.winnerId).toBe(bye?.participant1Id)
    expect(bye?.status).toBe('FINISHED')
  })
})

describe('advanceDoubleElimination — konvergensi untuk berbagai jumlah peserta', () => {
  const sizes = [2, 3, 4, 5, 6, 7, 8, 11, 16]

  for (const n of sizes) {
    it(`${n} peserta: turnamen selesai dengan tepat 1 juara`, () => {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`)
      const { matches, championId } = runTournament(ids, pickParticipant1)

      expect(championId).not.toBeNull()

      const losses = lossCounts(matches)
      for (const id of ids) {
        if (id === championId) {
          expect(losses[id] ?? 0).toBeLessThanOrEqual(1)
        } else {
          // Setiap peserta yang tereliminasi harus kalah TEPAT 2x — tidak lebih, tidak kurang.
          expect(losses[id]).toBe(2)
        }
      }
    })
  }
})

describe('advanceDoubleElimination — kasus 2 peserta (tanpa match losers bracket)', () => {
  it('pecundang ronde 1 langsung jadi juara losers bracket tanpa match tambahan', () => {
    const ids = ['a', 'b']
    const { matches, championId } = runTournament(ids, pickParticipant1)

    // Siapa pun peserta1 di match winners bracket ronde 1 (hasil shuffle) menang terus
    // (pickParticipant1) → dia juara winners bracket & grand final.
    const wbRound1 = matches.find((m) => m.bracket === 'WINNERS' && m.round === 1)
    expect(championId).toBe(wbRound1?.participant1Id)
    // Tidak ada match losers bracket sama sekali — lawannya langsung jadi juara LB by default.
    expect(matches.filter((m) => m.bracket === 'LOSERS')).toHaveLength(0)
    expect(matches.filter((m) => m.bracket === 'GRAND_FINAL')).toHaveLength(1)
  })
})

describe('advanceDoubleElimination — grand final & bracket reset', () => {
  it('juara losers bracket menang match pertama grand final → terjadi bracket reset', () => {
    const ids = ['a', 'b', 'c', 'd']
    // a & c menang winners bracket ronde 1 (a vs b, c vs d) → a juara WB.
    // b & d jatuh ke losers bracket, salah satu jadi juara LB.
    // Di grand final, juara LB (bukan juara WB) yang menang match pertama.
    let gfCount = 0
    const { matches, championId } = runTournament(ids, (m) => {
      if (m.bracket === 'GRAND_FINAL') {
        gfCount++
        // Match grand final pertama: peserta2 (juara LB) menang → reset.
        // Match grand final kedua (reset): peserta1 (juara WB) menang balik.
        return gfCount === 1 ? (m.participant2Id as string) : (m.participant1Id as string)
      }
      return m.participant1Id as string
    })

    const grandFinals = matches.filter((m) => m.bracket === 'GRAND_FINAL')
    expect(grandFinals).toHaveLength(2) // GF1 + bracket reset (GF2)
    expect(grandFinals.map((m) => m.round).sort()).toEqual([1, 2])
    expect(championId).not.toBeNull()

    // GF1 dimenangkan peserta2 (juara LB), GF2 dimenangkan peserta1 (juara WB awal) —
    // juara akhir turnamen harus pemenang GF2 (match terakhir), bukan GF1.
    const gf2 = grandFinals.find((m) => m.round === 2)
    expect(championId).toBe(gf2?.winnerId)
  })

  it('juara winners bracket menang grand final pertama → selesai tanpa reset', () => {
    const ids = ['a', 'b', 'c', 'd']
    const { matches, championId } = runTournament(ids, (m) =>
      m.bracket === 'GRAND_FINAL' ? (m.participant1Id as string) : (m.participant1Id as string)
    )

    const grandFinals = matches.filter((m) => m.bracket === 'GRAND_FINAL')
    expect(grandFinals).toHaveLength(1)
    expect(championId).toBe(grandFinals[0].winnerId)
  })
})

describe('advanceDoubleElimination — idempoten', () => {
  it('panggilan ulang dengan state yang sama tidak membuat match duplikat', () => {
    const ids = ['a', 'b', 'c', 'd']
    const matches: StoredMatch[] = seedDoubleEliminationBracket(ids).map((m, i) => ({
      ...m,
      id: `m${i}`,
      winnerId: m.winnerId ?? null,
      status: m.status ?? 'PENDING',
    }))
    matches[0].winnerId = matches[0].participant1Id
    matches[0].status = 'FINISHED'
    matches[1].winnerId = matches[1].participant1Id
    matches[1].status = 'FINISHED'

    const first = advanceDoubleElimination(matches)
    expect(first.newMatches.length).toBeGreaterThan(0)

    // Terapkan hasil pertama, lalu panggil lagi tanpa perubahan apa pun — tidak boleh ada
    // match baru lagi (mencegah duplikasi kalau endpoint dipanggil lebih dari sekali).
    let n = 0
    const applied = [...matches, ...first.newMatches.map((m) => toStored(() => n++, m))]
    const second = advanceDoubleElimination(applied)
    expect(second.newMatches).toHaveLength(0)
  })
})
