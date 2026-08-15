'use client'

import { useEffect } from 'react'

export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return

    if (process.env.NODE_ENV !== 'production') {
      // Service worker cache-first untuk aset statis aktif melawan HMR/Fast Refresh —
      // browser bisa terus menyajikan CSS/JS lama dari cache sementara dev server sudah
      // compile ulang, gejalanya "UI berubah tanpa style" yang membingungkan saat dev.
      // Jangan register di dev; lepas registrasi lama + cache lama kalau masih nyangkut
      // dari sesi sebelumnya supaya reload berikutnya otomatis bersih.
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((reg) => reg.unregister())
      })
      if ('caches' in window) {
        caches.keys().then((keys) => keys.forEach((key) => caches.delete(key)))
      }
      return
    }

    navigator.serviceWorker.register('/sw.js').catch(() => {})
  }, [])

  return null
}
