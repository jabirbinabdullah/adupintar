import webpush from 'web-push'
import prisma from './prisma'

webpush.setVapidDetails(
  process.env.VAPID_SUBJECT!,
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
  process.env.VAPID_PRIVATE_KEY!
)

export interface PushPayload {
  title: string
  message: string
  url?: string
}

export async function sendPushToUsers(userIds: string[], payload: PushPayload): Promise<void> {
  if (userIds.length === 0) return

  const subscriptions = await prisma.pushSubscription.findMany({
    where: { userId: { in: userIds } },
  })

  if (subscriptions.length === 0) return

  const body = JSON.stringify(payload)

  const results = await Promise.allSettled(
    subscriptions.map((sub) =>
      webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        body
      )
    )
  )

  // Hapus subscription yang sudah tidak valid (endpoint expired)
  const expiredEndpoints = subscriptions
    .filter((_, i) => {
      const result = results[i]
      if (result.status === 'rejected') {
        const status = (result.reason as { statusCode?: number })?.statusCode
        return status === 404 || status === 410
      }
      return false
    })
    .map((sub) => sub.endpoint)

  if (expiredEndpoints.length > 0) {
    await prisma.pushSubscription.deleteMany({
      where: { endpoint: { in: expiredEndpoints } },
    })
  }
}
