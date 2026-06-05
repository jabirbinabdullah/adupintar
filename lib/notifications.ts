import prisma from './prisma'
import type { NotificationType } from '@prisma/client'
import type { Server as ServerIO } from 'socket.io'

export async function createNotifications(
  userIds: string[],
  type: NotificationType,
  message: string,
  io?: ServerIO
) {
  if (userIds.length === 0) return

  await prisma.notification.createMany({
    data: userIds.map((userId) => ({ userId, type, message })),
  })

  // Push real-time ke user yang sedang online
  if (io) {
    for (const userId of userIds) {
      io.to(`user:${userId}`).emit('new-notification', { type, message })
    }
  }
}
