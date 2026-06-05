import { describe, it, expect } from 'vitest'

// Unit test logika penentu pemenang match kuis — tanpa DB
// Mencerminkan fungsi resolveQuizMatch di socket.ts

type Player = { id: string; name: string; userId?: string }

function determineWinner(
  scores: Record<string, number>,
  players: Player[],
  participant1UserId: string | null,
  participant2UserId: string | null
): 'p1' | 'p2' | 'draw' {
  const getScore = (userId: string | null) => {
    if (!userId) return 0
    const p = players.find((pl) => pl.userId === userId)
    return p ? (scores[p.id] ?? 0) : 0
  }

  const s1 = getScore(participant1UserId)
  const s2 = getScore(participant2UserId)

  if (s1 > s2) return 'p1'
  if (s2 > s1) return 'p2'
  return 'draw'
}

describe('Logika penentu pemenang kuis turnamen', () => {
  const players: Player[] = [
    { id: 'socket-1', name: 'Budi', userId: 'user-1' },
    { id: 'socket-2', name: 'Ani', userId: 'user-2' },
  ]

  it('participant1 menang jika skor lebih tinggi', () => {
    const scores = { 'socket-1': 30, 'socket-2': 20 }
    expect(determineWinner(scores, players, 'user-1', 'user-2')).toBe('p1')
  })

  it('participant2 menang jika skor lebih tinggi', () => {
    const scores = { 'socket-1': 10, 'socket-2': 20 }
    expect(determineWinner(scores, players, 'user-1', 'user-2')).toBe('p2')
  })

  it('seri jika skor sama', () => {
    const scores = { 'socket-1': 20, 'socket-2': 20 }
    expect(determineWinner(scores, players, 'user-1', 'user-2')).toBe('draw')
  })

  it('pemain yang tidak login dianggap skor 0', () => {
    const guestPlayers: Player[] = [
      { id: 'socket-1', name: 'Budi', userId: 'user-1' },
      { id: 'socket-2', name: 'Tamu' },
    ]
    const scores = { 'socket-1': 10, 'socket-2': 20 }
    // Tamu tidak punya userId, participant2UserId null
    expect(determineWinner(scores, guestPlayers, 'user-1', null)).toBe('p1')
  })
})
