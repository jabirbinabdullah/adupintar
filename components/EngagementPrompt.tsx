'use client'

import { useEffect, useState } from 'react'
import { Close } from '@/components/icons'
import PushNotificationToggle from '@/components/PushNotificationToggle'
import { useInstallPrompt } from '@/hooks/useInstallPrompt'

type Kind = 'push' | 'install' | null

const PUSH_DISMISS_KEY = 'engagement-push-dismissed'
const INSTALL_DISMISS_KEY = 'engagement-install-dismissed'

function sessionFlag(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function setSessionFlag(key: string) {
  try {
    sessionStorage.setItem(key, '1')
  } catch {
    // sessionStorage bisa gagal (mis. private mode) — paling buruk, prompt
    // tampil lagi di sesi ini. Tidak fatal, jadi diamkan saja.
  }
}

/**
 * Prompt engagement PWA (push notification & "tambahkan ke layar utama") —
 * sengaja ditempatkan di momen bernilai (kuis/solo/duel selesai), bukan
 * langsung saat register atau di landing page. Lihat Fase 8.6 di ROADMAP.md
 * dan item 11/Prioritas 5 di docs/follow-up-7-oktober-2026.md.
 *
 * Paling banyak menampilkan satu kartu per kemunculan: push kalau izinnya
 * belum pernah diputuskan user, kalau tidak baru install (kalau browser
 * sudah menawarkannya lewat `beforeinstallprompt`).
 */
export default function EngagementPrompt() {
  const { available: installAvailable, promptInstall } = useInstallPrompt()
  const [kind, setKind] = useState<Kind>(null)

  useEffect(() => {
    const pushSupported =
      'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
    const pushUndecided = pushSupported && Notification.permission === 'default'

    if (pushUndecided && !sessionFlag(PUSH_DISMISS_KEY)) {
      setKind('push')
    } else if (installAvailable && !sessionFlag(INSTALL_DISMISS_KEY)) {
      setKind('install')
    }
  }, [installAvailable])

  if (kind === null) return null

  const dismiss = () => {
    setSessionFlag(kind === 'push' ? PUSH_DISMISS_KEY : INSTALL_DISMISS_KEY)
    setKind(null)
  }

  const handleInstall = async () => {
    const outcome = await promptInstall()
    if (outcome !== 'unavailable') dismiss()
  }

  return (
    <div className="relative bg-brand-50 border border-brand-100 rounded-2xl p-5 text-left">
      <button
        onClick={dismiss}
        aria-label="Tutup"
        className="absolute top-3 right-3 text-gray-400 hover:text-gray-600"
      >
        <Close className="w-5 h-5" />
      </button>
      {kind === 'push' ? (
        <>
          <p className="font-semibold text-gray-900">Jangan sampai ketinggalan tantangan baru</p>
          <p className="text-sm text-gray-600 mt-1 mb-3">
            Aktifkan notifikasi supaya tahu begitu ada yang menantang duel atau kompetisi baru
            dimulai.
          </p>
          <PushNotificationToggle />
        </>
      ) : (
        <>
          <p className="font-semibold text-gray-900">Pasang Adu Pintar di layar utama</p>
          <p className="text-sm text-gray-600 mt-1 mb-3">
            Biar lebih cepat dibuka lain kali, tanpa buka browser dulu.
          </p>
          <button
            onClick={handleInstall}
            className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-lg transition-colors"
          >
            Tambahkan ke Layar Utama
          </button>
        </>
      )}
    </div>
  )
}
