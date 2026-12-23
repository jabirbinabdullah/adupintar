import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import SpectatePage from '@/app/quiz/[quizId]/spectate/page'

type Handler = (payload?: unknown) => void

const { fakeSocket, handlers } = vi.hoisted(() => {
  const handlers = new Map<string, Handler>()
  const fakeSocket = {
    id: 'socket-1',
    on: (event: string, handler: Handler) => {
      handlers.set(event, handler)
    },
    off: (event: string) => {
      handlers.delete(event)
    },
    emit: vi.fn(),
  }
  return { fakeSocket, handlers }
})

vi.mock('@/hooks/useSocket', () => ({ default: () => fakeSocket }))
vi.mock('next/navigation', () => ({
  useParams: () => ({ quizId: 'quiz-1' }),
  useRouter: () => ({ push: vi.fn() }),
}))

const server = (event: string, payload?: unknown) => act(() => handlers.get(event)?.(payload))

function showQuestion(index: number) {
  server('new-question', {
    content: `Soal ${index}`,
    options: [`Opsi ${index}A`, `Opsi ${index}B`],
    index,
    total: 2,
  })
}

// Urutan yang sama dengan server: kunci soal yang ditutup, lalu event berikutnya
function reveal(questionIndex: number) {
  server('question-reveal', {
    questionIndex,
    correctAnswer: '1',
    explanation: `Pembahasan ${questionIndex}`,
  })
}

const answerCard = (name: string) => screen.queryByRole('region', { name })

beforeEach(() => {
  handlers.clear()
  fakeSocket.emit.mockClear()
  render(<SpectatePage />)
  server('quiz-started', { timePerQuestion: 30 })
  showQuestion(0)
})

describe('Halaman penonton — jawaban yang diungkap', () => {
  it('tetap terlihat setelah soal berikutnya muncul', () => {
    reveal(0)
    showQuestion(1)

    const card = within(screen.getByRole('region', { name: 'Jawaban soal sebelumnya' }))
    expect(card.getByText('Soal 0')).toBeInTheDocument()
    expect(card.getByText('Opsi 0B')).toBeInTheDocument()
    expect(card.getByText('Pembahasan 0')).toBeInTheDocument()
    // Soal yang sedang berjalan belum punya kunci
    expect(screen.getByText('Pemain sedang menjawab...')).toBeInTheDocument()
    expect(screen.queryByText('✓')).not.toBeInTheDocument()
  })

  it('soal terakhir tampil di layar selesai', () => {
    reveal(0)
    server('quiz-finished', {})

    const card = within(screen.getByRole('region', { name: 'Jawaban soal terakhir' }))
    expect(card.getByText('Soal 0')).toBeInTheDocument()
    expect(card.getByText('Opsi 0B')).toBeInTheDocument()
  })

  it('tidak diulang di kartu selama soalnya masih di layar', () => {
    reveal(0)

    expect(screen.getByText('✓')).toBeInTheDocument()
    expect(answerCard('Jawaban soal sebelumnya')).not.toBeInTheDocument()
  })

  it('tidak terbawa ke sesi kuis yang baru', () => {
    reveal(0)
    server('quiz-started', { timePerQuestion: 30 })
    showQuestion(0)

    expect(answerCard('Jawaban soal sebelumnya')).not.toBeInTheDocument()
    expect(screen.queryByText('✓')).not.toBeInTheDocument()
  })
})
