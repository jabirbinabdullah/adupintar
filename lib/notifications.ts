import prisma from './prisma'
import { sendPushToUsers } from './webPush'
import type { NotificationType } from '@prisma/client'
import type { Server as ServerIO } from 'socket.io'

const NOTIFICATION_TITLES: Record<NotificationType, string> = {
  COMPETITION_STARTED: 'Kompetisi Dimulai',
  MATCH_SCHEDULED: 'Pertandingan Dijadwalkan',
  MATCH_FINISHED: 'Pertandingan Selesai',
  STREAK_REMINDER: 'Streak Kamu Hampir Hilang',
  ASSESSMENT_PUBLISHED: 'Ujian Baru Tersedia',
  DUEL_CHALLENGED: 'Tantangan Duel Baru',
  DUEL_DECLINED: 'Tantangan Duel Ditolak',
  DUEL_YOUR_TURN: 'Giliranmu Bermain',
  DUEL_FINISHED: 'Duel Selesai',
  LEAGUE_RESULT: 'Hasil Liga Mingguan',
  WEEKLY_AI_SUMMARY: 'Ringkasan Performa Mingguan',
  ASSESSMENT_SCORE_UPDATED: 'Skor Ujian Diperbarui',
}

export async function createNotifications(
  userIds: string[],
  type: NotificationType,
  message: string,
  io?: ServerIO,
  pushUrl?: string
) {
  if (userIds.length === 0) return

  await prisma.notification.createMany({
    data: userIds.map((userId) => ({ userId, type, message })),
  })

  // Kirim real-time (Socket.io) dan web push secara paralel
  await Promise.all([
    io
      ? Promise.all(
          userIds.map((userId) => {
            io.to(`user:${userId}`).emit('new-notification', { type, message })
            return Promise.resolve()
          })
        )
      : Promise.resolve(),
    sendPushToUsers(userIds, {
      title: NOTIFICATION_TITLES[type],
      message,
      url: pushUrl ?? '/',
    }).catch(() => {}), // Push gagal tidak boleh menggagalkan flow utama
  ])
}
