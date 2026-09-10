import { useEffect, useCallback, useRef } from 'react'

export type CheatEventType = 'TAB_SWITCH' | 'WINDOW_BLUR' | 'COPY_ATTEMPT' | 'PASTE_ATTEMPT'

// Tangkap sinyal anti-cheat (tab-switch/blur, copy/paste) dan kirim ke server
// dibatch tiap 5 detik (+ beforeunload) via POST /api/assessments/attempts/[attemptId]/events —
// dipakai baik mode async (AttemptRunner) maupun sesi ujian live.
export function useAntiCheatCapture({
  attemptId,
  active,
  detectTabSwitch,
  blockCopyPaste,
}: {
  attemptId: string
  active: boolean
  detectTabSwitch: boolean
  blockCopyPaste: boolean
}): { flush: () => void } {
  const eventBuffer = useRef<{ type: CheatEventType; occurredAt: string }[]>([])

  const flushEvents = useCallback(() => {
    if (eventBuffer.current.length === 0) return
    const events = eventBuffer.current
    eventBuffer.current = []
    fetch(`/api/assessments/attempts/${attemptId}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events }),
      keepalive: true,
    }).catch(() => {})
  }, [attemptId])

  useEffect(() => {
    if (!active) return
    const interval = setInterval(flushEvents, 5000)
    window.addEventListener('beforeunload', flushEvents)
    return () => {
      clearInterval(interval)
      window.removeEventListener('beforeunload', flushEvents)
      flushEvents()
    }
  }, [active, flushEvents])

  useEffect(() => {
    if (!active) return

    const record = (type: CheatEventType) => {
      eventBuffer.current.push({ type, occurredAt: new Date().toISOString() })
    }

    const onVisibility = () => {
      if (document.hidden) record('TAB_SWITCH')
    }
    const onBlur = () => record('WINDOW_BLUR')
    const onCopy = (e: ClipboardEvent) => {
      record('COPY_ATTEMPT')
      if (blockCopyPaste) e.preventDefault()
    }
    const onPaste = (e: ClipboardEvent) => {
      record('PASTE_ATTEMPT')
      if (blockCopyPaste) e.preventDefault()
    }

    if (detectTabSwitch) {
      document.addEventListener('visibilitychange', onVisibility)
      window.addEventListener('blur', onBlur)
    }
    if (blockCopyPaste) {
      document.addEventListener('copy', onCopy)
      document.addEventListener('paste', onPaste)
    }
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('copy', onCopy)
      document.removeEventListener('paste', onPaste)
    }
  }, [active, detectTabSwitch, blockCopyPaste])

  return { flush: flushEvents }
}
