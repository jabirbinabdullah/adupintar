import prisma from '@/lib/prisma'
import { addWeeklyLeagueXp } from '@/lib/league'
import type { XpSource } from '@prisma/client'

// Memberi XP ke user: catat di XpLog dan tambahkan ke total UserXp dalam satu transaksi.
// Dipanggil fire-and-forget dari socket handler — jangan pernah menunda respons ke client.
export async function awardXp(userId: string, source: XpSource, amount: number): Promise<number> {
  const [, userXp] = await prisma.$transaction([
    prisma.xpLog.create({
      data: { userId, source, amount },
    }),
    prisma.userXp.upsert({
      where: { userId },
      create: { userId, totalXp: amount },
      update: { totalXp: { increment: amount } },
    }),
  ])

  // Update entri liga mingguan (8.1 slice 2) — non-kritis, tidak boleh gagalkan pemberian XP.
  await addWeeklyLeagueXp(userId, amount, userXp.totalXp).catch((err: unknown) =>
    console.error('[league] gagal update entri liga mingguan:', err)
  )

  return userXp.totalXp
}
