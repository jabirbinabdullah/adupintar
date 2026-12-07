import { describe, it, expect, vi, beforeEach } from 'vitest'

const setVapidDetails = vi.fn()
const sendNotification = vi.fn()
vi.mock('web-push', () => ({ default: { setVapidDetails, sendNotification } }))

const findMany = vi.fn()
vi.mock('@/lib/prisma', () => ({
  default: { pushSubscription: { findMany, deleteMany: vi.fn() } },
}))

const VAPID = ['VAPID_SUBJECT', 'NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY'] as const

describe('webPush', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    for (const k of VAPID) delete process.env[k]
  })

  it('bisa di-import tanpa env VAPID (build tidak gagal)', async () => {
    await expect(import('@/lib/webPush')).resolves.toBeDefined()
    expect(setVapidDetails).not.toHaveBeenCalled()
  })

  it('tanpa env VAPID: tidak mengirim apa pun', async () => {
    const { sendPushToUsers } = await import('@/lib/webPush')
    await sendPushToUsers(['u1'], { title: 't', message: 'm' })
    expect(findMany).not.toHaveBeenCalled()
    expect(sendNotification).not.toHaveBeenCalled()
  })

  it('dengan env VAPID: mengatur kunci sekali lalu mengirim', async () => {
    process.env.VAPID_SUBJECT = 'mailto:a@example.com'
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'pub'
    process.env.VAPID_PRIVATE_KEY = 'priv'
    findMany.mockResolvedValue([{ endpoint: 'e', p256dh: 'p', auth: 'a' }])
    sendNotification.mockResolvedValue({})
    const { sendPushToUsers } = await import('@/lib/webPush')
    await sendPushToUsers(['u1'], { title: 't', message: 'm' })
    await sendPushToUsers(['u1'], { title: 't', message: 'm' })
    expect(setVapidDetails).toHaveBeenCalledTimes(1)
    expect(sendNotification).toHaveBeenCalledTimes(2)
  })
})
