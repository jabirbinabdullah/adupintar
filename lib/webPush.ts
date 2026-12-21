import { setVapidDetails, sendNotification } from 'web-push'
import prisma from './prisma'

// Kunci VAPID diatur saat pertama dipakai, bukan saat modul dimuat: tanpa env VAPID
// (mis. build preview) modul tetap bisa di-import dan push dilewati.
let vapidReady = false

function ensureVapid(): boolean {
  if (vapidReady) return true
  const subject = process.env.VAPID_SUBJECT
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  if (!subject || !publicKey || !privateKey) return false
  setVapidDetails(subject, publicKey, privateKey)
  vapidReady = true
  return true
}

export interface PushPayload {
  title: string
  message: string
  url?: string
}

export async function sendPushToUsers(userIds: string[], payload: PushPayload): Promise<void> {
  if (userIds.length === 0 || !ensureVapid()) return

  const subscriptions = await prisma.pushSubscription.findMany({
    where: { userId: { in: userIds } },
  })

  if (subscriptions.length === 0) return

  const body = JSON.stringify(payload)

  const results = await Promise.allSettled(
    subscriptions.map((sub) =>
      sendNotification(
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
