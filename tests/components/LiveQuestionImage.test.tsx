import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SpectatePage from '@/app/quiz/[quizId]/spectate/page'
import LiveAttemptRunner from '@/app/assessments/[id]/live/LiveAttemptRunner'
import LiveHostRunner from '@/app/admin/assessments/[id]/live/LiveHostRunner'

type Handler = (payload?: unknown) => void

const { fakeSocket, handlers, sessionValue } = vi.hoisted(() => {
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
  // Objek tetap: LiveHostRunner memasang ulang handler tiap `session` berganti.
  const sessionValue = { data: { user: { id: 'u1', name: 'Alice' } } }
  return { fakeSocket, handlers, sessionValue }
})

vi.mock('@/hooks/useSocket', () => ({ default: () => fakeSocket }))
vi.mock('@/hooks/useAntiCheatCapture', () => ({ useAntiCheatCapture: vi.fn() }))
vi.mock('next/navigation', () => ({
  useParams: () => ({ quizId: 'quiz-1' }),
  useRouter: () => ({ push: vi.fn() }),
}))
vi.mock('next-auth/react', () => ({ useSession: () => sessionValue }))

const server = (event: string, payload?: unknown) => act(() => handlers.get(event)?.(payload))

const imageUrl = 'https://res.cloudinary.com/demo/image/upload/soal.png'

function showQuestion(index: number, url: string | null) {
  server('new-question', {
    id: `q${index}`,
    content: `Soal ${index}`,
    options: ['Opsi A', 'Opsi B'],
    imageUrl: url,
    index,
    total: 2,
  })
}

const pages: [string, () => Promise<void>][] = [
  [
    'halaman penonton',
    async () => {
      render(<SpectatePage />)
    },
  ],
  [
    'ujian live (siswa)',
    async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      render(<LiveAttemptRunner assessmentId="a1" blockCopyPaste={false} detectTabSwitch={false} />)
      await userEvent.setup().click(screen.getByRole('button', { name: 'Gabung Sesi Live' }))
    },
  ],
  [
    'ujian live (host)',
    async () => {
      render(<LiveHostRunner assessmentId="a1" />)
      server('update-player-list', [{ id: 'p1', name: 'Siswa' }])
    },
  ],
]

beforeEach(() => {
  handlers.clear()
  fakeSocket.emit.mockClear()
})

describe.each(pages)('Gambar soal — %s', (_name, open) => {
  async function start() {
    await open()
    server('quiz-started', { timePerQuestion: 30 })
  }

  it('menampilkan gambar kalau soal punya imageUrl', async () => {
    await start()
    showQuestion(0, imageUrl)

    expect(screen.getByRole('img', { name: 'Gambar soal' })).toHaveAttribute('src', imageUrl)
  })

  it('tidak menampilkan gambar kalau imageUrl kosong', async () => {
    await start()
    showQuestion(0, imageUrl)
    showQuestion(1, null)

    expect(screen.getByText('Soal 1')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Gambar soal' })).not.toBeInTheDocument()
  })
})
