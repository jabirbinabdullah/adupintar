'use client'

import { useEffect } from 'react'
import { registerInstallPromptCapture } from '@/hooks/useInstallPrompt'

// Dipasang sekali di root layout, terpisah dari ServiceWorkerRegister, supaya
// event `beforeinstallprompt` tertangkap sedini mungkin — jauh sebelum
// EngagementPrompt (yang baru mount di layar "kuis selesai") butuh event itu.
export default function InstallPromptCapture() {
  useEffect(() => registerInstallPromptCapture(), [])
  return null
}
