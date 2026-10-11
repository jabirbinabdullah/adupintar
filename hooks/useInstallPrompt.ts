import { useEffect, useState } from 'react'

// Chrome belum menstandardisasi tipe event ini di lib.dom.d.ts bawaan TypeScript.
interface BeforeInstallPromptEvent extends Event {
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
  prompt(): Promise<void>
}

// Singleton modul, bukan React Context — event `beforeinstallprompt` browser
// cuma ditembak sekali per page load dan bisa muncul sebelum komponen yang
// butuh event ini (mis. EngagementPrompt di layar "selesai") sempat mount.
// `InstallPromptCapture` di root layout menangkapnya lebih dulu dan menyimpannya
// di sini supaya tetap tersedia kapan pun nanti dibutuhkan.
let deferredEvent: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((listener) => listener())
}

/** Dipanggil sekali dari komponen root (lihat `components/InstallPromptCapture.tsx`). */
export function registerInstallPromptCapture(): () => void {
  if (typeof window === 'undefined') return () => {}

  const handleBeforeInstallPrompt = (e: Event) => {
    // Cegah mini-infobar bawaan browser — kita tampilkan tombol sendiri di
    // momen bernilai (lihat EngagementPrompt), bukan langsung di halaman manapun.
    e.preventDefault()
    deferredEvent = e as BeforeInstallPromptEvent
    notify()
  }
  const handleAppInstalled = () => {
    deferredEvent = null
    notify()
  }

  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
  window.addEventListener('appinstalled', handleAppInstalled)

  return () => {
    window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.removeEventListener('appinstalled', handleAppInstalled)
  }
}

export function useInstallPrompt() {
  const [available, setAvailable] = useState(deferredEvent !== null)

  useEffect(() => {
    const update = () => setAvailable(deferredEvent !== null)
    update()
    listeners.add(update)
    return () => {
      listeners.delete(update)
    }
  }, [])

  const promptInstall = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredEvent) return 'unavailable'
    const event = deferredEvent
    await event.prompt()
    const choice = await event.userChoice
    deferredEvent = null
    notify()
    return choice.outcome
  }

  return { available, promptInstall }
}
