import { describe, it, expect } from 'vitest'
import {
  registerSchema,
  loginSchema,
  createTeamSchema,
  createCompetitionSchema,
  submitAnswerSchema,
  createDuelSchema,
} from '@/lib/schemas'

// describe() mengelompokkan test yang berkaitan
// it() atau test() mendefinisikan satu skenario pengujian

describe('registerSchema', () => {
  it('menerima data valid', () => {
    const result = registerSchema.safeParse({
      name: 'Budi Santoso',
      email: 'budi@example.com',
      password: 'rahasia123',
    })
    expect(result.success).toBe(true)
  })

  it('menolak nama terlalu pendek', () => {
    const result = registerSchema.safeParse({
      name: 'X',
      email: 'budi@example.com',
      password: 'rahasia123',
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0].message).toBe('Nama minimal 2 karakter')
    }
  })

  it('menolak format email tidak valid', () => {
    const result = registerSchema.safeParse({
      name: 'Budi',
      email: 'bukan-email',
      password: 'rahasia123',
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0].message).toBe('Format email tidak valid')
    }
  })

  it('menolak password terlalu pendek', () => {
    const result = registerSchema.safeParse({
      name: 'Budi',
      email: 'budi@example.com',
      password: '123',
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0].message).toBe('Password minimal 8 karakter')
    }
  })

  it('menolak jika semua field kosong', () => {
    const result = registerSchema.safeParse({})
    expect(result.success).toBe(false)
    if (!result.success) {
      // Harus ada 3 error — satu per field
      expect(result.error.issues.length).toBe(3)
    }
  })
})

describe('loginSchema', () => {
  it('menerima email dan password valid', () => {
    const result = loginSchema.safeParse({
      email: 'budi@example.com',
      password: 'apapun',
    })
    expect(result.success).toBe(true)
  })

  it('menolak password kosong', () => {
    const result = loginSchema.safeParse({
      email: 'budi@example.com',
      password: '',
    })
    expect(result.success).toBe(false)
  })
})

describe('createTeamSchema', () => {
  it('menerima nama tim valid', () => {
    const result = createTeamSchema.safeParse({ name: 'Tim Garuda' })
    expect(result.success).toBe(true)
  })

  it('menolak nama tim dengan karakter tidak diizinkan', () => {
    const result = createTeamSchema.safeParse({ name: 'Tim@#!' })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0].message).toContain('hanya boleh mengandung')
    }
  })

  it('menolak nama tim terlalu pendek', () => {
    const result = createTeamSchema.safeParse({ name: 'AB' })
    expect(result.success).toBe(false)
  })

  it('menolak nama tim terlalu panjang', () => {
    const result = createTeamSchema.safeParse({ name: 'A'.repeat(31) })
    expect(result.success).toBe(false)
  })
})

describe('createCompetitionSchema', () => {
  it('menerima data kompetisi valid', () => {
    const result = createCompetitionSchema.safeParse({
      name: 'Turnamen Musim Panas',
      type: 'INDIVIDUAL',
      format: 'SINGLE_ELIMINATION',
    })
    expect(result.success).toBe(true)
  })

  it('menolak tipe kompetisi tidak valid', () => {
    const result = createCompetitionSchema.safeParse({
      name: 'Turnamen',
      type: 'INVALID_TYPE',
      format: 'SINGLE_ELIMINATION',
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0].message).toBe('Tipe kompetisi tidak valid')
    }
  })

  it('menolak format kompetisi tidak valid', () => {
    const result = createCompetitionSchema.safeParse({
      name: 'Turnamen',
      type: 'TEAM',
      format: 'FORMAT_ANEH',
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0].message).toBe('Format kompetisi tidak valid')
    }
  })
})

describe('submitAnswerSchema', () => {
  it('menerima jawaban tanpa timeSpent (opsional)', () => {
    const result = submitAnswerSchema.safeParse({ answer: 'Jakarta' })
    expect(result.success).toBe(true)
  })

  it('menerima jawaban dengan timeSpent valid', () => {
    const result = submitAnswerSchema.safeParse({ answer: 'Jakarta', timeSpent: 12 })
    expect(result.success).toBe(true)
  })

  it('menolak jawaban kosong', () => {
    const result = submitAnswerSchema.safeParse({ answer: '' })
    expect(result.success).toBe(false)
  })

  it('menolak timeSpent di luar rentang (>600 atau negatif)', () => {
    expect(submitAnswerSchema.safeParse({ answer: 'A', timeSpent: 601 }).success).toBe(false)
    expect(submitAnswerSchema.safeParse({ answer: 'A', timeSpent: -1 }).success).toBe(false)
  })
})

describe('createDuelSchema', () => {
  it('menerima opponentId & quizId valid', () => {
    const result = createDuelSchema.safeParse({ opponentId: 'user-2', quizId: 'quiz-1' })
    expect(result.success).toBe(true)
  })

  it('menolak opponentId atau quizId kosong', () => {
    expect(createDuelSchema.safeParse({ opponentId: '', quizId: 'quiz-1' }).success).toBe(false)
    expect(createDuelSchema.safeParse({ opponentId: 'user-2', quizId: '' }).success).toBe(false)
  })
})
