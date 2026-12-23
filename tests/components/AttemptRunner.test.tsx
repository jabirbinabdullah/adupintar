import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/hooks/useAntiCheatCapture', () => ({
  useAntiCheatCapture: () => ({ flush: vi.fn() }),
}))

import AttemptRunner from '@/app/assessments/[id]/attempt/AttemptRunner'

const SOAL = { id: 'q1', content: 'Ibu kota Indonesia?', imageUrl: null, type: 'SHORT_ANSWER' }

type Call = { method: string; url: string; body?: unknown }
let calls: Call[]

const json = (body: unknown, status = 200) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response)

beforeEach(() => {
  calls = []
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      if (method === 'GET') {
        return json({
          data: {
            attempt: {
              id: 'att-1',
              status: 'IN_PROGRESS',
              expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
              score: null,
              maxScore: 10,
              needsManualGrading: false,
            },
            assessment: { title: 'UH 1', blockCopyPaste: false, detectTabSwitch: false },
            questions: [{ ...SOAL, options: null }],
            answers: [{ questionId: 'q1', answer: null }],
          },
        })
      }
      if (url.endsWith('/submit')) {
        return json({
          data: { status: 'SUBMITTED', score: 0, maxScore: 10, needsManualGrading: true },
        })
      }
      return json({ data: {} })
    })
  )
  vi.stubGlobal(
    'confirm',
    vi.fn(() => true)
  )
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const patches = () => calls.filter((c) => c.method === 'PATCH')

async function renderRunner() {
  render(<AttemptRunner attemptId="att-1" assessmentId="a1" />)
  const input = (await screen.findByPlaceholderText('Ketik jawabanmu')) as HTMLInputElement
  // Timer palsu baru dinyalakan setelah soal termuat (pemuatan memakai promise nyata).
  vi.useFakeTimers()
  return input
}

describe('AttemptRunner — jawaban Isian Singkat', () => {
  it('menyimpan otomatis setelah jeda mengetik, bukan di setiap ketikan', async () => {
    const input = await renderRunner()

    fireEvent.change(input, { target: { value: 'Jak' } })
    fireEvent.change(input, { target: { value: 'Jakarta' } })
    expect(patches()).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(800)

    expect(patches()).toHaveLength(1)
    expect(patches()[0].body).toEqual({ answer: 'Jakarta' })
    expect(patches()[0].url).toContain('/answers/q1')
  })

  it('mengirim jawaban yang belum tersimpan sebelum submit (tidak hilang)', async () => {
    const input = await renderRunner()

    fireEvent.change(input, { target: { value: 'Jakarta' } })
    // Submit sebelum jeda debounce habis.
    fireEvent.click(screen.getByText('Submit Ujian'))
    await vi.advanceTimersByTimeAsync(0)

    const order = calls.filter((c) => c.method !== 'GET').map((c) => `${c.method} ${c.url}`)
    expect(order).toEqual([
      'PATCH /api/assessments/attempts/att-1/answers/q1',
      'POST /api/assessments/attempts/att-1/submit',
    ])
    expect(patches()[0].body).toEqual({ answer: 'Jakarta' })
  })

  it('mengosongkan isian mengirim string kosong agar jawaban terhapus', async () => {
    const input = await renderRunner()

    fireEvent.change(input, { target: { value: 'Jakarta' } })
    await vi.advanceTimersByTimeAsync(800)
    fireEvent.change(input, { target: { value: '' } })
    await vi.advanceTimersByTimeAsync(800)

    expect(patches().map((p) => p.body)).toEqual([{ answer: 'Jakarta' }, { answer: '' }])
  })

  it('meninggalkan kolom (blur) langsung menyimpan tanpa menunggu jeda', async () => {
    const input = await renderRunner()

    fireEvent.change(input, { target: { value: ' Jakarta ' } })
    fireEvent.blur(input)
    await vi.advanceTimersByTimeAsync(0)

    expect(patches()).toHaveLength(1)
    expect(patches()[0].body).toEqual({ answer: 'Jakarta' })
  })
})
