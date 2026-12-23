import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import QuizPage from '@/app/quiz/[quizId]/page'

type Handler = (payload?: unknown) => void

// Socket tiruan: `server()` mensimulasikan event yang datang dari server/transport,
// `emit` merekam apa yang dikirim halaman.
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
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null }) }))

const server = (event: string, payload?: unknown) => act(() => handlers.get(event)?.(payload))

const joinCalls = () => fakeSocket.emit.mock.calls.filter(([event]) => event === 'join-room')

function reconnect(newId: string) {
  server('disconnect')
  fakeSocket.id = newId
  server('connect')
}

function ackLastJoin(response: { quizRunning: boolean }) {
  const ack = joinCalls().at(-1)?.[2] as (r: { quizRunning: boolean }) => void
  act(() => ack(response))
}

async function join() {
  const user = userEvent.setup()
  render(<QuizPage />)
  await user.type(screen.getByPlaceholderText('Nama Anda'), 'Alice')
  await user.click(screen.getByRole('button', { name: 'Gabung' }))
  server('update-player-list', [{ id: fakeSocket.id, name: 'Alice' }])
  return user
}

function startQuiz() {
  server('quiz-started', { timePerQuestion: 30 })
  server('new-question', { content: 'Soal contoh', options: ['Opsi A', 'Opsi B'], index: 0 })
}

beforeEach(() => {
  fakeSocket.id = 'socket-1'
  fakeSocket.emit.mockClear()
  handlers.clear()
})

describe('QuizPage — reconnect', () => {
  it('mengirim join-room ulang dengan data yang sama setelah koneksi tersambung lagi', async () => {
    await join()
    reconnect('socket-2')

    expect(joinCalls()).toHaveLength(2)
    expect(joinCalls()[1][1]).toEqual(joinCalls()[0][1])
  })

  it('tidak join dua kali pada koneksi pertama (emit join-room masih dibuffer)', async () => {
    await join()
    server('connect')

    expect(joinCalls()).toHaveLength(1)
  })

  it('tidak join otomatis kalau pengguna belum menekan Gabung', () => {
    render(<QuizPage />)
    reconnect('socket-2')

    expect(joinCalls()).toHaveLength(0)
  })

  it('tidak join ulang setelah kuis selesai', async () => {
    await join()
    startQuiz()
    server('quiz-finished', {})
    reconnect('socket-2')

    expect(joinCalls()).toHaveLength(1)
  })

  it('kembali ke lobby dengan pemberitahuan kalau sesi sudah hilang di server', async () => {
    await join()
    startQuiz()
    reconnect('socket-2')
    ackLastJoin({ quizRunning: false })

    expect(screen.queryByText('Soal contoh')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('sesi kuis sudah berakhir')
  })

  it('tetap di soal kalau sesi masih berjalan', async () => {
    await join()
    startQuiz()
    reconnect('socket-2')
    ackLastJoin({ quizRunning: true })

    expect(screen.getByText('Soal contoh')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('melepas status host kalau setelah join ulang bukan lagi pemain pertama', async () => {
    await join()
    expect(screen.getByRole('button', { name: 'Mulai Kuis!' })).toBeInTheDocument()

    reconnect('socket-2')
    server('update-player-list', [
      { id: 'socket-bob', name: 'Bob' },
      { id: 'socket-2', name: 'Alice' },
    ])

    expect(screen.queryByRole('button', { name: 'Mulai Kuis!' })).not.toBeInTheDocument()
  })
})

describe('QuizPage — jawaban ditolak', () => {
  it('membuka lagi tombol jawaban dan memberi tahu pemain, tidak menunggu answer-result', async () => {
    const user = await join()
    startQuiz()
    await user.click(screen.getByRole('button', { name: 'Opsi A' }))
    expect(screen.getByRole('button', { name: 'Opsi A' })).toBeDisabled()

    server('answer-rejected', { questionIndex: 0 })

    expect(screen.getByRole('button', { name: 'Opsi A' })).toBeEnabled()
    expect(screen.getByRole('alert')).toHaveTextContent('Jawaban belum terkirim')
  })

  it('mengabaikan penolakan untuk soal yang sudah lewat', async () => {
    const user = await join()
    startQuiz()
    server('new-question', { content: 'Soal kedua', options: ['Opsi C', 'Opsi D'], index: 1 })
    await user.click(screen.getByRole('button', { name: 'Opsi C' }))

    server('answer-rejected', { questionIndex: 0 })

    expect(screen.getByRole('button', { name: 'Opsi C' })).toBeDisabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('QuizPage — akun dipakai di koneksi lain', () => {
  it('kembali ke form gabung dengan pemberitahuan, dan tidak merebut lagi otomatis', async () => {
    await join()
    startQuiz()
    server('player-replaced')

    expect(screen.queryByText('Soal contoh')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gabung' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mulai Kuis!' })).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('tab atau perangkat lain')

    reconnect('socket-2')
    expect(joinCalls()).toHaveLength(1)
  })

  it('tidak menghapus layar hasil kalau kuis sudah selesai', async () => {
    await join()
    startQuiz()
    server('quiz-finished', {})
    server('player-replaced')

    expect(screen.getByText('Kuis Selesai!')).toBeInTheDocument()
  })

  it('soal susulan yang sudah dijawab akun ini tidak bisa dijawab lagi', async () => {
    await join()
    server('quiz-started', { timePerQuestion: 30 })
    server('new-question', {
      content: 'Soal contoh',
      options: ['Opsi A', 'Opsi B'],
      index: 0,
      alreadyAnswered: true,
    })

    expect(screen.getByRole('button', { name: 'Opsi A' })).toBeDisabled()
  })

  it('soal susulan memakai sisa waktu dari server', async () => {
    await join()
    server('quiz-started', { timePerQuestion: 30 })
    server('new-question', {
      content: 'Soal contoh',
      options: ['Opsi A', 'Opsi B'],
      index: 0,
      timeLimit: 30,
      timeLeft: 7,
    })

    expect(screen.getByText('7s')).toBeInTheDocument()
  })
})

describe('QuizPage — tampilan soal', () => {
  it('menampilkan teks soal dari field content yang dikirim server', async () => {
    await join()
    server('quiz-started', { timePerQuestion: 30 })
    server('new-question', {
      id: 'q1',
      content: 'Berapa bit dalam satu byte?',
      type: 'MULTIPLE_CHOICE',
      options: ['4', '8'],
      index: 0,
      total: 1,
    })

    expect(screen.getByText('Berapa bit dalam satu byte?')).toBeInTheDocument()
  })
})

describe('QuizPage — gambar soal', () => {
  const imageUrl = 'https://res.cloudinary.com/demo/image/upload/soal.png'
  const showQuestion = (index: number, url: string | null) =>
    server('new-question', {
      id: `q${index}`,
      content: `Soal ${index}`,
      options: ['Opsi A', 'Opsi B'],
      imageUrl: url,
      index,
    })

  it('menampilkan gambar kalau soal punya imageUrl', async () => {
    await join()
    server('quiz-started', { timePerQuestion: 30 })
    showQuestion(0, imageUrl)

    expect(screen.getByRole('img', { name: 'Gambar soal' })).toHaveAttribute('src', imageUrl)
  })

  it('tidak menampilkan gambar, termasuk sisa soal sebelumnya, kalau imageUrl kosong', async () => {
    await join()
    server('quiz-started', { timePerQuestion: 30 })
    showQuestion(0, imageUrl)
    showQuestion(1, null)

    expect(screen.queryByRole('img', { name: 'Gambar soal' })).not.toBeInTheDocument()
  })
})

describe('QuizPage — hasil jawaban setelah soal berakhir', () => {
  const showQuestion = (index: number) =>
    server('new-question', { content: `Soal ${index}`, options: ['Opsi A', 'Opsi B'], index })
  const result = (questionIndex: number, correct: boolean, xpAwarded: number) =>
    server('answer-result', { questionIndex, correct, xpAwarded })

  async function answerFirst() {
    const user = await join()
    server('quiz-started', { timePerQuestion: 30 })
    showQuestion(0)
    await user.click(screen.getByRole('button', { name: 'Opsi A' }))
  }

  it('baru bilang terkirim setelah server menerima jawaban', async () => {
    await answerFirst()
    expect(screen.queryByText(/Jawaban terkirim/)).not.toBeInTheDocument()

    server('answer-received', { questionIndex: 0 })

    expect(screen.getByText(/Jawaban terkirim/)).toBeInTheDocument()
    expect(screen.queryByText(/Jawaban (Benar|Salah)/)).not.toBeInTheDocument()
  })

  it('menampilkan hasil soal sebelumnya di soal berikutnya', async () => {
    await answerFirst()
    result(0, true, 10)
    showQuestion(1)

    expect(screen.getByText(/Soal sebelumnya/)).toHaveTextContent('Jawaban Benar! +10 XP')
  })

  it('tidak membawa hasil lama ke soal yang lebih jauh', async () => {
    await answerFirst()
    result(0, true, 10)
    showQuestion(1)
    showQuestion(2)

    expect(screen.queryByText(/Soal sebelumnya/)).not.toBeInTheDocument()
  })

  it('menampilkan hasil soal terakhir di layar selesai', async () => {
    await answerFirst()
    result(0, false, 0)
    server('quiz-finished', {})

    expect(screen.getByText(/Soal terakhir/)).toHaveTextContent('Jawaban Salah.')
  })
})
