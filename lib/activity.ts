import prisma from './prisma'
import type { ActivityType } from '@prisma/client'

export async function recordActivity(
  actorId: string,
  type: ActivityType,
  description: string,
  competitionId?: string
) {
  return prisma.activityFeed
    .create({
      data: { actorId, type, description, competitionId: competitionId ?? null },
    })
    .catch(console.error)
}
