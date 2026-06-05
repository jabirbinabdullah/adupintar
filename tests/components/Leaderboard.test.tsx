import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import Leaderboard from '@/components/Leaderboard'

const mockPlayers = [
  { id: 'socket-1', name: 'Budi' },
  { id: 'socket-2', name: 'Ani' },
  { id: 'socket-3', name: 'Citra' },
]

const mockScores = {
  'socket-1': 30,
  'socket-2': 50,
  'socket-3': 10,
}

describe('Leaderboard', () => {
  it('menampilkan heading Leaderboard', () => {
    render(<Leaderboard scores={mockScores} players={mockPlayers} />)
    expect(screen.getByText('Leaderboard')).toBeInTheDocument()
  })

  it('menampilkan semua nama pemain', () => {
    render(<Leaderboard scores={mockScores} players={mockPlayers} />)
    expect(screen.getByText('Budi')).toBeInTheDocument()
    expect(screen.getByText('Ani')).toBeInTheDocument()
    expect(screen.getByText('Citra')).toBeInTheDocument()
  })

  it('mengurutkan pemain berdasarkan skor tertinggi ke terendah', () => {
    render(<Leaderboard scores={mockScores} players={mockPlayers} />)
    const rows = screen.getAllByRole('row')
    // rows[0] = header, rows[1] = rank 1, dst.
    expect(rows[1]).toHaveTextContent('Ani')   // skor 50 — tertinggi
    expect(rows[2]).toHaveTextContent('Budi')  // skor 30
    expect(rows[3]).toHaveTextContent('Citra') // skor 10 — terendah
  })

  it('menampilkan skor dengan benar', () => {
    render(<Leaderboard scores={mockScores} players={mockPlayers} />)
    expect(screen.getByText('50')).toBeInTheDocument()
    expect(screen.getByText('30')).toBeInTheDocument()
    expect(screen.getByText('10')).toBeInTheDocument()
  })

  it('menampilkan "Unknown Player" untuk pemain yang tidak dikenal', () => {
    const scoresWithUnknown = { ...mockScores, 'ghost-id': 99 }
    render(<Leaderboard scores={scoresWithUnknown} players={mockPlayers} />)
    expect(screen.getByText('Unknown Player')).toBeInTheDocument()
  })

  it('menampilkan nomor rank dengan benar', () => {
    render(<Leaderboard scores={mockScores} players={mockPlayers} />)
    // Rank ditampilkan dengan prefix # sesuai desain baru
    expect(screen.getByText('#1')).toBeInTheDocument()
    expect(screen.getByText('#2')).toBeInTheDocument()
    expect(screen.getByText('#3')).toBeInTheDocument()
  })

  it('menampilkan pesan kosong jika tidak ada pemain', () => {
    render(<Leaderboard scores={{}} players={[]} />)
    expect(screen.getByText('Leaderboard')).toBeInTheDocument()
    // Desain baru: ada baris "Belum ada skor" saat kosong
    expect(screen.getByText('Belum ada skor')).toBeInTheDocument()
  })
})
