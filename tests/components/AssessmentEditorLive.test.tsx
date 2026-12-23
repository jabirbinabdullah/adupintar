import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

import AssessmentEditor from '@/app/admin/assessments/[id]/edit/AssessmentEditor'

afterEach(cleanup)

const soal = (id: string, type: string) => ({
  id,
  content: `Soal ${id}`,
  type,
  difficulty: 'EASY',
  points: 10,
  category: { id: 'c1', name: 'Umum', icon: '📚', color: '#000' },
})

function renderEditor(types: string[]) {
  render(
    <AssessmentEditor
      assessment={{
        id: 'a1',
        title: 'UH 1',
        description: null,
        type: 'HARIAN',
        status: 'PUBLISHED',
        windowStart: '2026-01-01T00:00:00.000Z',
        windowEnd: '2026-01-02T00:00:00.000Z',
        durationMinutes: 30,
        shuffleQuestions: false,
        shuffleOptions: false,
        blockCopyPaste: false,
        detectTabSwitch: false,
      }}
      initialQuestions={types.map((type, i) => soal(`q${i}`, type))}
      initialBankQuestions={[]}
      categories={[]}
      kelasList={[]}
      initialTargetKelasIds={[]}
    />
  )
}

describe('AssessmentEditor — tombol sesi live', () => {
  it('ditawarkan untuk ujian tanpa soal isian', () => {
    renderEditor(['MULTIPLE_CHOICE', 'TRUE_FALSE'])
    expect(screen.getByRole('link', { name: 'Mulai Sesi Live' }).getAttribute('href')).toBe(
      '/admin/assessments/a1/live'
    )
  })

  it('diganti penjelasan kalau ujian berisi soal isian', () => {
    renderEditor(['MULTIPLE_CHOICE', 'SHORT_ANSWER'])
    expect(screen.queryByRole('link', { name: 'Mulai Sesi Live' })).toBeNull()
    expect(screen.getByText(/Sesi live tidak tersedia/)).toBeTruthy()
  })
})
