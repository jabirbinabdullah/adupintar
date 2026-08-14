import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  generateQuestions,
  generateHint,
  generateWeeklySummary,
  DeepSeekApiError,
  AiFormatError,
} from '@/lib/ai'

function mockFetchOnce(body: unknown, ok = true) {
  return vi.fn().mockResolvedValue({
    ok,
    json: () => Promise.resolve(body),
  })
}

function chatResponse(content: unknown) {
  return { choices: [{ message: { content: JSON.stringify(content) } }] }
}

const ORIGINAL_FETCH = global.fetch
const ORIGINAL_KEY = process.env.DEEPSEEK_API_KEY

beforeEach(() => {
  process.env.DEEPSEEK_API_KEY = 'test-key'
})

afterEach(() => {
  global.fetch = ORIGINAL_FETCH
  process.env.DEEPSEEK_API_KEY = ORIGINAL_KEY
})

describe('generateQuestions', () => {
  it('mengirim request dengan model & format JSON yang benar', async () => {
    const fetchMock = mockFetchOnce(
      chatResponse({
        soal: [
          {
            content: 'Ibu kota Indonesia?',
            options: ['Jakarta', 'Bandung', 'Surabaya', 'Medan'],
            correctAnswer: 'A',
            explanation: 'Jakarta adalah ibu kota',
            points: 1,
          },
        ],
      })
    )
    global.fetch = fetchMock as never

    await generateQuestions({
      topic: 'Geografi Indonesia',
      categoryName: 'Geografi',
      difficulty: 'EASY',
      type: 'MULTIPLE_CHOICE',
      count: 1,
    })

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.deepseek.com/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer test-key' }),
      })
    )
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(body.model).toBe('deepseek-chat')
    expect(body.response_format).toEqual({ type: 'json_object' })
  })

  it('menormalisasi correctAnswer huruf MC ke index string', async () => {
    global.fetch = mockFetchOnce(
      chatResponse({
        soal: [
          {
            content: 'Q',
            options: ['A', 'B', 'C', 'D'],
            correctAnswer: 'C',
            explanation: 'x',
            points: 2,
          },
        ],
      })
    ) as never

    const result = await generateQuestions({
      topic: 't',
      categoryName: 'c',
      difficulty: 'MEDIUM',
      type: 'MULTIPLE_CHOICE',
      count: 1,
    })

    expect(result[0].correctAnswer).toBe('2')
  })

  it('menormalisasi correctAnswer TRUE_FALSE "Benar"/"Salah" ke 0/1', async () => {
    global.fetch = mockFetchOnce(
      chatResponse({ soal: [{ content: 'Q', correctAnswer: 'Salah', explanation: 'x' }] })
    ) as never

    const result = await generateQuestions({
      topic: 't',
      categoryName: 'c',
      difficulty: 'EASY',
      type: 'TRUE_FALSE',
      count: 1,
    })

    expect(result[0].correctAnswer).toBe('1')
    expect(result[0].options).toEqual(['Benar', 'Salah'])
  })

  it('melempar DeepSeekApiError saat fetch tidak ok', async () => {
    global.fetch = mockFetchOnce({ error: 'quota exceeded' }, false) as never

    await expect(
      generateQuestions({
        topic: 't',
        categoryName: 'c',
        difficulty: 'EASY',
        type: 'SHORT_ANSWER',
        count: 1,
      })
    ).rejects.toThrow(DeepSeekApiError)
  })

  it('melempar AiFormatError saat "soal" bukan array', async () => {
    global.fetch = mockFetchOnce(chatResponse({ soal: 'bukan array' })) as never

    await expect(
      generateQuestions({
        topic: 't',
        categoryName: 'c',
        difficulty: 'EASY',
        type: 'SHORT_ANSWER',
        count: 1,
      })
    ).rejects.toThrow(AiFormatError)
  })

  it('melempar error biasa (bukan DeepSeekApiError/AiFormatError) saat konten bukan JSON valid', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ choices: [{ message: { content: 'bukan json' } }] }),
    }) as never

    await expect(
      generateQuestions({
        topic: 't',
        categoryName: 'c',
        difficulty: 'EASY',
        type: 'SHORT_ANSWER',
        count: 1,
      })
    ).rejects.not.toThrow(DeepSeekApiError)
  })
})

describe('generateHint', () => {
  it('mengembalikan teks hint dari respons', async () => {
    global.fetch = mockFetchOnce(chatResponse({ hint: 'Coba pikirkan lagi konteksnya.' })) as never

    const hint = await generateHint({
      questionContent: 'Ibu kota Indonesia?',
      wrongAnswerGiven: 'Bandung',
      difficulty: 'EASY',
    })

    expect(hint).toBe('Coba pikirkan lagi konteksnya.')
  })

  it('mengembalikan string kosong jika field hint bukan string', async () => {
    global.fetch = mockFetchOnce(chatResponse({ hint: 123 })) as never

    const hint = await generateHint({
      questionContent: 'Q',
      wrongAnswerGiven: 'X',
      difficulty: 'EASY',
    })

    expect(hint).toBe('')
  })

  it('melempar DeepSeekApiError saat fetch tidak ok', async () => {
    global.fetch = mockFetchOnce({}, false) as never

    await expect(
      generateHint({ questionContent: 'Q', wrongAnswerGiven: 'X', difficulty: 'EASY' })
    ).rejects.toThrow(DeepSeekApiError)
  })
})

describe('generateWeeklySummary', () => {
  it('mengembalikan teks summary dari respons', async () => {
    global.fetch = mockFetchOnce(chatResponse({ summary: 'Minggu ini kamu hebat, Budi!' })) as never

    const summary = await generateWeeklySummary({
      displayName: 'Budi',
      quizzesPlayed: 5,
      totalScore: 200,
      xpGained: 100,
      currentStreak: 3,
      weakestCategory: 'Sejarah',
    })

    expect(summary).toBe('Minggu ini kamu hebat, Budi!')
  })

  it('mengembalikan string kosong jika field summary bukan string', async () => {
    global.fetch = mockFetchOnce(chatResponse({})) as never

    const summary = await generateWeeklySummary({
      displayName: 'Budi',
      quizzesPlayed: 1,
      totalScore: 10,
      xpGained: 5,
      currentStreak: 1,
      weakestCategory: null,
    })

    expect(summary).toBe('')
  })
})
