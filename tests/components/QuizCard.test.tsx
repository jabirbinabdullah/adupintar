import { describe, it, expect, vi, beforeAll } from 'vitest'

// Mock next/navigation — not available in jsdom test environment
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import QuizCard from '@/components/QuizCard'

// Data dummy untuk test — tidak perlu database
const mockQuiz = {
  id: 'tech-quiz-1',
  title: 'Kuis Teknologi Dasar',
  questions: [
    { text: 'Apa kepanjangan CPU?', options: ['A', 'B', 'C', 'D'], correctAnswer: 0 },
    { text: 'Berapa bit dalam satu byte?', options: ['4', '8', '16', '32'], correctAnswer: 1 },
  ],
}

describe('QuizCard', () => {
  it('menampilkan judul kuis', () => {
    render(<QuizCard quiz={mockQuiz} onStart={() => {}} />)
    // screen.getByText mencari elemen yang mengandung teks tersebut
    expect(screen.getByText('Kuis Teknologi Dasar')).toBeInTheDocument()
  })

  it('menampilkan jumlah pertanyaan dengan benar', () => {
    render(<QuizCard quiz={mockQuiz} onStart={() => {}} />)
    expect(screen.getByText('2 Pertanyaan')).toBeInTheDocument()
  })

  it('menampilkan tombol Mulai Kuis', () => {
    render(<QuizCard quiz={mockQuiz} onStart={() => {}} />)
    expect(screen.getByRole('button', { name: 'Mulai Kuis' })).toBeInTheDocument()
  })

  it('memanggil onStart dengan quiz.id saat tombol diklik', async () => {
    // vi.fn() membuat fungsi palsu yang bisa kita pantau apakah dipanggil
    const handleStart = vi.fn()
    render(<QuizCard quiz={mockQuiz} onStart={handleStart} />)

    await userEvent.click(screen.getByRole('button', { name: 'Mulai Kuis' }))

    expect(handleStart).toHaveBeenCalledOnce()
    expect(handleStart).toHaveBeenCalledWith('tech-quiz-1')
  })

  it('menampilkan "1 Pertanyaan" untuk kuis dengan satu soal', () => {
    const singleQuestion = { ...mockQuiz, questions: [mockQuiz.questions[0]] }
    render(<QuizCard quiz={singleQuestion} onStart={() => {}} />)
    expect(screen.getByText('1 Pertanyaan')).toBeInTheDocument()
  })
})
