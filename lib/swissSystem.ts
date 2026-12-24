// Algoritma turnamen Swiss — murni (tanpa Prisma) supaya gampang ditest dan dipakai
// ulang dari start.ts (seeding ronde 1) dan matches/[matchId].ts (ronde berikutnya).
//
// Tiap ronde, peserta dipasangkan berdasarkan poin saat ini (menang 3, seri 1, kalah 0 —
// skala sama dengan ROUND_ROBIN supaya bisa pakai model LeagueStanding & UI klasemen yang
// sama persis), dihindari pasangan yang sudah pernah main. Kalau sisa peserta ganjil tidak
// ada lawan baru yang tersedia, dipasangkan ulang saja dengan yang tersisa (simplifikasi —
// bukan algoritma pairing turnamen catur resmi yang penuh, tapi tetap sah: tidak ada yang
// main 2x lawan yang sama kalau masih ada opsi lain). Turnamen berjalan jumlah ronde tetap
// (ceil(log2(n)), formula Swiss standar), juara ditentukan dari poin akhir (lihat
// resolveChampion di lib/competitionExport.ts — reuse logika ROUND_ROBIN, termasuk
// kemungkinan beberapa juara seri poin).

export type SwissMatchStatus = 'PENDING' | 'IN_PROGRESS' | 'FINISHED'

export interface SwissMatchInput {
  round: number
  participant1Id: string | null
  participant2Id: string | null
  winnerId: string | null // null + FINISHED = seri
  status: SwissMatchStatus
}

export interface NewSwissMatch {
  round: number
  participant1Id: string | null
  participant2Id: string | null
  winnerId?: string
  status?: 'FINISHED'
}

export interface SwissAdvanceResult {
  newMatches: NewSwissMatch[]
  tournamentFinished: boolean
}

export function shuffle<T>(array: T[]): T[] {
  const result = [...array]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

// Formula Swiss standar: cukup ronde untuk secara teori memisahkan satu pemuncak
// (tanpa mempertimbangkan seri). Minimal 1 ronde.
export function totalSwissRounds(participantCount: number): number {
  return Math.max(1, Math.ceil(Math.log2(Math.max(participantCount, 2))))
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

function pairRound(
  ranked: { id: string; points: number }[],
  playedPairs: Set<string>,
  round: number
): NewSwissMatch[] {
  const sorted = [...ranked].sort((a, b) => b.points - a.points)
  const paired = new Set<string>()
  const matches: NewSwissMatch[] = []

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]
    if (paired.has(a.id)) continue

    let opponent: (typeof sorted)[number] | null = null
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]
      if (paired.has(b.id)) continue
      if (!playedPairs.has(pairKey(a.id, b.id))) {
        opponent = b
        break
      }
    }
    // Semua sisa peserta sudah pernah lawan a — pasangkan saja dengan yang tersisa pertama.
    if (!opponent) {
      for (let j = i + 1; j < sorted.length; j++) {
        if (!paired.has(sorted[j].id)) {
          opponent = sorted[j]
          break
        }
      }
    }

    if (opponent) {
      paired.add(a.id)
      paired.add(opponent.id)
      matches.push({ round, participant1Id: a.id, participant2Id: opponent.id })
    }
  }

  // Peserta ganjil yang tersisa tanpa lawan → bye (menang penuh otomatis).
  const leftover = sorted.find((p) => !paired.has(p.id))
  if (leftover) {
    matches.push({
      round,
      participant1Id: leftover.id,
      participant2Id: null,
      winnerId: leftover.id,
      status: 'FINISHED',
    })
  }

  return matches
}

// Seeding ronde 1 (dipanggil dari start.ts) — acak peserta, belum ada poin/riwayat lawan.
export function seedSwissBracket(participantIds: string[]): NewSwissMatch[] {
  const ranked = shuffle(participantIds).map((id) => ({ id, points: 0 }))
  return pairRound(ranked, new Set(), 1)
}

function computePoints(matches: SwissMatchInput[]): Map<string, number> {
  const points = new Map<string, number>()
  const add = (id: string | null, amount: number) => {
    if (!id) return
    points.set(id, (points.get(id) ?? 0) + amount)
  }
  for (const m of matches) {
    if (m.status !== 'FINISHED') continue
    if (!m.participant2Id) {
      add(m.participant1Id, 3) // bye = menang penuh
    } else if (m.winnerId === m.participant1Id) {
      add(m.participant1Id, 3)
    } else if (m.winnerId === m.participant2Id) {
      add(m.participant2Id, 3)
    } else {
      add(m.participant1Id, 1)
      add(m.participant2Id, 1)
    }
  }
  return points
}

function computePlayedPairs(matches: SwissMatchInput[]): Set<string> {
  const set = new Set<string>()
  for (const m of matches) {
    if (m.participant1Id && m.participant2Id) {
      set.add(pairKey(m.participant1Id, m.participant2Id))
    }
  }
  return set
}

/**
 * Derivasi ulang state dari seluruh match yang sudah ada, lalu kembalikan ronde
 * berikutnya kalau ronde saat ini sudah tuntas. Idempotent seperti advanceDoubleElimination.
 */
export function advanceSwiss(
  matches: SwissMatchInput[],
  participantCount: number
): SwissAdvanceResult {
  if (matches.length === 0) return { newMatches: [], tournamentFinished: false }

  const maxRound = Math.max(...matches.map((m) => m.round))
  const currentRoundMatches = matches.filter((m) => m.round === maxRound)
  if (!currentRoundMatches.every((m) => m.status === 'FINISHED')) {
    return { newMatches: [], tournamentFinished: false }
  }

  const totalRounds = totalSwissRounds(participantCount)
  if (maxRound >= totalRounds) {
    return { newMatches: [], tournamentFinished: true }
  }

  const points = computePoints(matches)
  const ids = [
    ...new Set(
      matches
        .flatMap((m) => [m.participant1Id, m.participant2Id])
        .filter((id): id is string => !!id)
    ),
  ]
  const ranked = ids.map((id) => ({ id, points: points.get(id) ?? 0 }))
  const playedPairs = computePlayedPairs(matches)

  return { newMatches: pairRound(ranked, playedPairs, maxRound + 1), tournamentFinished: false }
}
