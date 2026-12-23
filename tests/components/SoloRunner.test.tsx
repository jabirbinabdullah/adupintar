import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/components/EngagementPrompt', () => ({ default: () => null }))

import SoloRunner from '@/app/solo/[quizId]/SoloRunner'

const json = (status: number, body: object) =>
  Promise.resolve({ status, json: () => Promise.resolve(body) } as Response)

afterEach(() => vi.unstubAllGlobals())

describe('SoloRunner — soal sedang dipakai sesi live', () => {
  it('menampilkan pesan tanpa membuang soal, supaya bisa dicoba lagi', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url.endsWith('/answer')) return json(423, { error: 'Soal ini sedang dipakai' })
      if (url.endsWith('/attempts')) return json(201, { data: { attemptId: 'a1' } })
      return json(200, {
        data: {
          attempt: { id: 'a1', status: 'IN_PROGRESS', currentQuestionIndex: 0, totalQuestions: 1 },
          quizName: 'Kuis',
          currentQuestion: {
            id: 'q1',
            content: 'Ibu kota?',
            type: 'MULTIPLE_CHOICE',
            options: ['Jakarta', 'Bandung'],
            timeLimit: 10,
          },
        },
      })
    })
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<SoloRunner quizId="quiz-1" quizName="Kuis" />)

    await user.click(await screen.findByRole('button', { name: /Jakarta/ }))

    expect(screen.getByText('Soal ini sedang dipakai')).toBeInTheDocument()
    expect(screen.getByText('Ibu kota?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Jakarta/ })).toBeEnabled()
  })
})
