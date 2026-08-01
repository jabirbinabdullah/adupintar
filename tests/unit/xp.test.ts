import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/prisma', () => ({
  default: {
    $transaction: vi.fn((ops: unknown[]) => Promise.all(ops)),
    xpLog: { create: vi.fn().mockResolvedValue({ id: 'log-1' }) },
    userXp: { upsert: vi.fn() },
  },
}))

import prisma from '@/lib/prisma'
import { awardXp } from '@/lib/xp'

describe('awardXp', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mencatat XpLog dan menambah total UserXp lewat satu transaksi', async () => {
    vi.mocked(prisma.userXp.upsert).mockResolvedValue({ userId: 'u1', totalXp: 25 } as never)

    const total = await awardXp('u1', 'QUIZ_ANSWER_CORRECT', 5)

    expect(total).toBe(25)
    expect(prisma.xpLog.create).toHaveBeenCalledWith({
      data: { userId: 'u1', source: 'QUIZ_ANSWER_CORRECT', amount: 5 },
    })
    expect(prisma.userXp.upsert).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      create: { userId: 'u1', totalXp: 5 },
      update: { totalXp: { increment: 5 } },
    })
  })

  it('memakai increment (bukan overwrite) untuk user yang sudah punya UserXp', async () => {
    vi.mocked(prisma.userXp.upsert).mockResolvedValue({ userId: 'u1', totalXp: 45 } as never)

    await awardXp('u1', 'QUIZ_COMPLETED', 20)

    expect(prisma.userXp.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { totalXp: { increment: 20 } } })
    )
  })
})
