import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/prisma', () => ({
  default: {
    duel: { findUnique: vi.fn(), update: vi.fn() },
    quizAttempt: { findMany: vi.fn() },
  },
}))
vi.mock('@/lib/notifications', () => ({
  createNotifications: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/lib/achievements', () => ({
  evaluateAchievements: vi.fn().mockResolvedValue([]),
}))

import prisma from '@/lib/prisma'
import { createNotifications } from '@/lib/notifications'
import { evaluateAchievements } from '@/lib/achievements'
import { getDuelTurnUserId, onDuelAttemptFinished } from '@/lib/duel'

describe('getDuelTurnUserId', () => {
  const DUEL = { status: 'ACTIVE' as const, challengerId: 'c1', opponentId: 'o1' }

  it('null jika duel belum ACTIVE', () => {
    expect(getDuelTurnUserId({ ...DUEL, status: 'PENDING' as never }, [])).toBeNull()
  })

  it('giliran challenger jika belum ada attempt sama sekali', () => {
    expect(getDuelTurnUserId(DUEL, [])).toBe('c1')
  })

  it('giliran challenger jika attempt-nya belum FINISHED', () => {
    const attempts = [{ userId: 'c1', status: 'IN_PROGRESS' as const }]
    expect(getDuelTurnUserId(DUEL, attempts)).toBe('c1')
  })

  it('giliran opponent setelah attempt challenger FINISHED', () => {
    const attempts = [{ userId: 'c1', status: 'FINISHED' as const }]
    expect(getDuelTurnUserId(DUEL, attempts)).toBe('o1')
  })

  it('null (tidak ada giliran) setelah keduanya FINISHED', () => {
    const attempts = [
      { userId: 'c1', status: 'FINISHED' as const },
      { userId: 'o1', status: 'FINISHED' as const },
    ]
    expect(getDuelTurnUserId(DUEL, attempts)).toBeNull()
  })
})

describe('onDuelAttemptFinished', () => {
  beforeEach(() => vi.clearAllMocks())

  it('no-op jika duel tidak ditemukan atau tidak ACTIVE', async () => {
    vi.mocked(prisma.duel.findUnique).mockResolvedValue(null)
    await onDuelAttemptFinished('duel-1', { userId: 'c1' } as never)
    expect(createNotifications).not.toHaveBeenCalled()
  })

  it('challenger selesai: notifikasi DUEL_YOUR_TURN ke opponent, belum resolve pemenang', async () => {
    vi.mocked(prisma.duel.findUnique).mockResolvedValue({
      id: 'duel-1',
      status: 'ACTIVE',
      challengerId: 'c1',
      opponentId: 'o1',
    } as never)

    await onDuelAttemptFinished('duel-1', { userId: 'c1' } as never)

    expect(createNotifications).toHaveBeenCalledWith(
      ['o1'],
      'DUEL_YOUR_TURN',
      expect.any(String),
      undefined,
      '/duel/duel-1/play'
    )
    expect(prisma.duel.update).not.toHaveBeenCalled()
  })

  it('opponent selesai & challenger sudah FINISHED: resolve winner (challenger menang)', async () => {
    vi.mocked(prisma.duel.findUnique).mockResolvedValue({
      id: 'duel-1',
      status: 'ACTIVE',
      challengerId: 'c1',
      opponentId: 'o1',
    } as never)
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([
      { userId: 'c1', finishedAt: new Date(), score: 50 },
      { userId: 'o1', finishedAt: new Date(), score: 30 },
    ] as never)

    await onDuelAttemptFinished('duel-1', { userId: 'o1' } as never)

    expect(prisma.duel.update).toHaveBeenCalledWith({
      where: { id: 'duel-1' },
      data: { status: 'FINISHED', winnerId: 'c1', finishedAt: expect.any(Date) },
    })
    expect(createNotifications).toHaveBeenCalledWith(
      ['c1', 'o1'],
      'DUEL_FINISHED',
      expect.any(String),
      undefined,
      '/duel/duel-1'
    )
    expect(evaluateAchievements).toHaveBeenCalledWith('c1')
  })

  it('skor seri -> winnerId null, tidak ada evaluasi achievement pemenang', async () => {
    vi.mocked(prisma.duel.findUnique).mockResolvedValue({
      id: 'duel-1',
      status: 'ACTIVE',
      challengerId: 'c1',
      opponentId: 'o1',
    } as never)
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([
      { userId: 'c1', finishedAt: new Date(), score: 40 },
      { userId: 'o1', finishedAt: new Date(), score: 40 },
    ] as never)

    await onDuelAttemptFinished('duel-1', { userId: 'o1' } as never)

    expect(prisma.duel.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ winnerId: null }) })
    )
    expect(evaluateAchievements).not.toHaveBeenCalled()
  })
})
