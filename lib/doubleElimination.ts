// Algoritma bracket double-elimination — murni (tanpa Prisma) supaya gampang ditest
// dan dipakai ulang dari start.ts (seeding awal) dan matches/[matchId].ts (advancement).
//
// Peserta tereliminasi setelah kalah 2x: sekali di winners bracket (lalu main lagi di
// losers bracket) atau 2x langsung di losers bracket. Losers bracket di modul ini TIDAK
// mengikuti seeding posisi tradisional (minor/major round) — tiap ronde losers bracket
// cuma menggabungkan sisa pemenang ronde losers sebelumnya dengan pecundang baru dari
// winners bracket ronde yang sama, lalu dipasangkan berurutan. Ini tetap double-elimination
// yang sah (tidak ada yang tereliminasi sebelum kalah 2x, konvergen ke satu grand final),
// hanya lebih sederhana dari bracket seeding turnamen esports resmi.

export type MatchBracketSide = 'WINNERS' | 'LOSERS' | 'GRAND_FINAL'

export interface BracketMatchInput {
  round: number
  bracket: MatchBracketSide
  participant1Id: string | null
  participant2Id: string | null
  winnerId: string | null
  status: 'PENDING' | 'IN_PROGRESS' | 'FINISHED'
}

export interface NewBracketMatch {
  round: number
  bracket: MatchBracketSide
  participant1Id: string | null
  participant2Id: string | null
  winnerId?: string
  status?: 'FINISHED'
}

export interface AdvanceResult {
  newMatches: NewBracketMatch[]
  tournamentFinished: boolean
  championId: string | null
}

export function shuffle<T>(array: T[]): T[] {
  const result = [...array]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

// Pasangkan berurutan (tanpa acak) — sisa ganjil dapat bye (otomatis menang, FINISHED).
// Dipakai untuk seeding ronde winners bracket >1 dan semua ronde losers bracket.
function pairAdjacent(ids: string[], round: number, bracket: MatchBracketSide): NewBracketMatch[] {
  const matches: NewBracketMatch[] = []
  for (let i = 0; i < ids.length; i += 2) {
    const a = ids[i]
    const b = ids[i + 1]
    matches.push({
      round,
      bracket,
      participant1Id: a,
      participant2Id: b ?? null,
      ...(b ? {} : { winnerId: a, status: 'FINISHED' as const }),
    })
  }
  return matches
}

// Seeding awal (dipanggil dari start.ts) — acak peserta lalu pasangkan, round 1 winners bracket.
export function seedDoubleEliminationBracket(participantIds: string[]): NewBracketMatch[] {
  return pairAdjacent(shuffle(participantIds), 1, 'WINNERS')
}

function loserOf(m: BracketMatchInput): string | null {
  if (!m.winnerId || !m.participant1Id || !m.participant2Id) return null // bye, tidak ada pecundang
  return m.winnerId === m.participant1Id ? m.participant2Id : m.participant1Id
}

const allFinished = (matches: BracketMatchInput[]) =>
  matches.length > 0 && matches.every((m) => m.status === 'FINISHED')

/**
 * Derivasi ulang seluruh state bracket dari daftar match yang sudah ada, lalu kembalikan
 * match baru yang perlu dibuat. Idempotent: dipanggil ulang tiap kali sebuah match selesai,
 * aman dipanggil berkali-kali (cuma menghasilkan match yang belum pernah dibuat).
 */
export function advanceDoubleElimination(matches: BracketMatchInput[]): AdvanceResult {
  const newMatches: NewBracketMatch[] = []

  const wbMatches = matches.filter((m) => m.bracket === 'WINNERS')
  const lbMatches = matches.filter((m) => m.bracket === 'LOSERS')
  const gfMatches = matches.filter((m) => m.bracket === 'GRAND_FINAL')

  const wbMaxRound = wbMatches.length > 0 ? Math.max(...wbMatches.map((m) => m.round)) : 0
  const lastWbRoundMatches = wbMatches.filter((m) => m.round === wbMaxRound)

  // --- Winners bracket: lanjutkan ke ronde berikutnya kalau ronde terakhir sudah selesai ---
  let wbChampionId: string | null = null
  if (wbMaxRound > 0 && allFinished(lastWbRoundMatches)) {
    const winners = lastWbRoundMatches.map((m) => m.winnerId).filter((w): w is string => !!w)
    if (winners.length === 1) {
      wbChampionId = winners[0]
    } else if (winners.length >= 2) {
      const nextRoundExists = wbMatches.some((m) => m.round === wbMaxRound + 1)
      if (!nextRoundExists) {
        newMatches.push(...pairAdjacent(winners, wbMaxRound + 1, 'WINNERS'))
      }
    }
  }

  // --- Losers bracket: gabungkan sisa pemenang ronde LB sebelumnya + pecundang WB ronde sama ---
  const lbMaxRound = lbMatches.length > 0 ? Math.max(...lbMatches.map((m) => m.round)) : 0
  let lbChampionId: string | null = null

  for (let r = lbMaxRound + 1; ; r++) {
    const alreadyExists = lbMatches.some((m) => m.round === r)
    if (alreadyExists) continue // seharusnya tidak terjadi (r > lbMaxRound), jaga-jaga saja

    const wbRoundRMatches = wbMatches.filter((m) => m.round === r)
    let wbRoundReady: boolean
    let losersFromWb: string[]
    if (r <= wbMaxRound) {
      wbRoundReady = allFinished(wbRoundRMatches)
      losersFromWb = wbRoundReady
        ? wbRoundRMatches.map(loserOf).filter((w): w is string => !!w)
        : []
    } else if (wbChampionId !== null) {
      // Winners bracket sudah tuntas sebelum ronde r — tidak akan pernah ada pecundang baru.
      wbRoundReady = true
      losersFromWb = []
    } else {
      // Winners bracket belum sampai/selesai di ronde ini — belum bisa ditentukan.
      wbRoundReady = false
      losersFromWb = []
    }

    const prevLbRoundMatches = lbMatches.filter((m) => m.round === r - 1)
    const prevLbReady =
      r === 1 || prevLbRoundMatches.length === 0 || allFinished(prevLbRoundMatches)
    const survivorsFromLb = prevLbReady
      ? prevLbRoundMatches.map((m) => m.winnerId).filter((w): w is string => !!w)
      : []

    if (!wbRoundReady || !prevLbReady) break // belum cukup informasi untuk ronde r, berhenti

    const pool = [...survivorsFromLb, ...losersFromWb]
    const noMoreWbLossesComing = r > wbMaxRound || (r === wbMaxRound && wbChampionId !== null)

    if (pool.length === 0) break // losers bracket juga sudah tuntas (ditangani di bawah)

    if (pool.length === 1 && noMoreWbLossesComing) {
      lbChampionId = pool[0]
      break
    }

    newMatches.push(...pairAdjacent(pool, r, 'LOSERS'))
    break // ronde baru belum tentu langsung selesai (ada match nyata) — tunggu panggilan berikutnya
  }

  // --- Grand final (dengan bracket reset kalau juara losers bracket menang match pertama) ---
  let tournamentFinished = false
  let championId: string | null = null

  if (wbChampionId && lbChampionId) {
    const gf1 = gfMatches.find((m) => m.round === 1)
    if (!gf1) {
      newMatches.push({
        round: 1,
        bracket: 'GRAND_FINAL',
        participant1Id: wbChampionId,
        participant2Id: lbChampionId,
      })
    } else if (gf1.status === 'FINISHED') {
      if (gf1.winnerId === wbChampionId) {
        tournamentFinished = true
        championId = wbChampionId
      } else {
        const gf2 = gfMatches.find((m) => m.round === 2)
        if (!gf2) {
          newMatches.push({
            round: 2,
            bracket: 'GRAND_FINAL',
            participant1Id: wbChampionId,
            participant2Id: lbChampionId,
          })
        } else if (gf2.status === 'FINISHED') {
          tournamentFinished = true
          championId = gf2.winnerId
        }
      }
    }
  }

  return { newMatches, tournamentFinished, championId }
}
