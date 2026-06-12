'use client'

import { useState, useEffect } from 'react'

type PermissionState = 'unsupported' | 'loading' | 'denied' | 'subscribed' | 'unsubscribed'

async function getSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.ready
  return reg.pushManager.getSubscription()
}

async function subscribe(): Promise<void> {
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
  })
  await fetch('/api/notifications/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sub),
  })
}

async function unsubscribe(sub: PushSubscription): Promise<void> {
  await fetch('/api/notifications/subscribe', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: sub.endpoint }),
  })
  await sub.unsubscribe()
}

export default function PushNotificationToggle() {
  const [state, setState] = useState<PermissionState>('loading')
  const [subscription, setSubscription] = useState<PushSubscription | null>(null)

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      setState('unsupported')
      return
    }
    if (Notification.permission === 'denied') {
      setState('denied')
      return
    }
    getSubscription().then((sub) => {
      setSubscription(sub)
      setState(sub ? 'subscribed' : 'unsubscribed')
    })
  }, [])

  async function handleToggle() {
    if (state === 'subscribed' && subscription) {
      setState('loading')
      await unsubscribe(subscription)
      setSubscription(null)
      setState('unsubscribed')
      return
    }

    setState('loading')
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') {
      setState('denied')
      return
    }
    await subscribe()
    const sub = await getSubscription()
    setSubscription(sub)
    setState('subscribed')
  }

  if (state === 'unsupported') return null

  return (
    <div className="flex items-center gap-3">
      <span className="text-sm text-gray-700">Notifikasi Push</span>
      <button
        onClick={handleToggle}
        disabled={state === 'loading' || state === 'denied'}
        aria-label={state === 'subscribed' ? 'Nonaktifkan notifikasi' : 'Aktifkan notifikasi'}
        className={[
          'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
          state === 'subscribed' ? 'bg-brand-600' : 'bg-gray-300',
          state === 'loading' || state === 'denied'
            ? 'opacity-50 cursor-not-allowed'
            : 'cursor-pointer',
        ].join(' ')}
      >
        <span
          className={[
            'inline-block h-4 w-4 rounded-full bg-white shadow transition-transform',
            state === 'subscribed' ? 'translate-x-6' : 'translate-x-1',
          ].join(' ')}
        />
      </button>
      {state === 'denied' && <span className="text-xs text-red-500">Izin ditolak di browser</span>}
    </div>
  )
}
