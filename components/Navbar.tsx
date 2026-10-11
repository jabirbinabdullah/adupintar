'use client'

import Link from 'next/link'
import { signOut, useSession } from 'next-auth/react'
import { useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'

type Notification = {
  id: string
  type: string
  message: string
  read: boolean
  createdAt: string
}

type NotificationsResponse = {
  data?: { notifications: Notification[] }
}

const navLink = 'text-gray-600 hover:text-brand-600 text-sm font-medium transition-colors'

function NotificationBell({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  // SWR dedup + cache: endpoint ini dipanggil ulang tiap NotificationBell mount
  // (tiap navigasi, karena Navbar dirender per-halaman), jadi dedup di sini berharga.
  const { data, mutate } = useSWR<NotificationsResponse>('/api/notifications', fetcher)
  const notifications = data?.data?.notifications ?? []
  const unreadCount = notifications.filter((n) => !n.read).length

  // Sambungkan ke socket dan listen notif baru
  useEffect(() => {
    const socket = io({ path: '/api/socket' })
    socket.emit('join-user', userId)

    socket.on('new-notification', (notif: { type: string; message: string }) => {
      const newNotif: Notification = {
        id: Date.now().toString(),
        type: notif.type,
        message: notif.message,
        read: false,
        createdAt: new Date().toISOString(),
      }
      mutate(
        (prev) => ({ data: { notifications: [newNotif, ...(prev?.data?.notifications ?? [])] } }),
        { revalidate: false }
      )
    })

    return () => {
      socket.emit('leave-user', userId)
      socket.disconnect()
    }
  }, [userId, mutate])

  // Tutup dropdown saat klik di luar
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const handleOpen = async () => {
    setOpen((v) => !v)
    if (!open && unreadCount > 0) {
      await fetch('/api/notifications/read', { method: 'PUT' })
      mutate(
        (prev) =>
          prev?.data
            ? {
                data: { notifications: prev.data.notifications.map((n) => ({ ...n, read: true })) },
              }
            : prev,
        { revalidate: false }
      )
    }
  }

  const timeAgo = (iso: string) => {
    const diff = Date.now() - new Date(iso).getTime()
    const m = Math.floor(diff / 60000)
    if (m < 1) return 'baru saja'
    if (m < 60) return `${m} menit lalu`
    const h = Math.floor(m / 60)
    if (h < 24) return `${h} jam lalu`
    return `${Math.floor(h / 24)} hari lalu`
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={handleOpen}
        className="relative text-gray-500 hover:text-brand-600 transition-colors p-1"
        aria-label="Notifikasi"
      >
        {/* Bell icon */}
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="w-5 h-5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.8}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 00-5-5.917V5a1 1 0 10-2 0v.083A6 6 0 006 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 bg-red-500 text-white text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 bg-white border border-gray-200 rounded-xl shadow-lg z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-800">Notifikasi</span>
            {unreadCount === 0 && notifications.length > 0 && (
              <span className="text-xs text-gray-400">Semua sudah dibaca</span>
            )}
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-gray-50">
            {notifications.length === 0 && (
              <p className="text-sm text-gray-400 px-4 py-6 text-center">Belum ada notifikasi.</p>
            )}
            {notifications.map((n) => (
              <div key={n.id} className={`px-4 py-3 ${n.read ? 'bg-white' : 'bg-blue-50'}`}>
                <p className="text-sm text-gray-800 leading-snug">{n.message}</p>
                <p className="text-xs text-gray-400 mt-1">{timeAgo(n.createdAt)}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

type NavItem = { href: string; label: string }

export default function Navbar() {
  const { data: session } = useSession()
  const [mobileOpen, setMobileOpen] = useState(false)
  const isAdmin = session?.user?.role === 'ADMIN'

  // Daftar link nav tunggal — dipakai untuk render desktop (row) & mobile (sheet)
  // supaya keduanya tidak pernah bisa "menceng" satu sama lain.
  const navItems: NavItem[] = [
    { href: '/', label: 'Kuis' },
    { href: '/competitions', label: 'Kompetisi' },
    { href: '/leaderboard', label: 'Leaderboard' },
    ...(session ? [{ href: '/solo', label: 'Kuis Solo' }] : []),
    ...(session ? [{ href: '/quiz/discover', label: 'Jelajahi' }] : []),
    ...(session ? [{ href: '/duel', label: 'Duel' }] : []),
    ...(session ? [{ href: '/feed', label: 'Feed' }] : []),
    ...(session ? [{ href: '/assessments', label: 'Ujian' }] : []),
    { href: '/profile', label: 'Profil' },
  ]

  return (
    <nav className="bg-white border-b border-gray-200 sticky top-0 z-20">
      <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between">
        <Link href="/" className="font-bold text-brand-600 text-lg tracking-tight">
          Adu Pintar
        </Link>

        {/* Nav lengkap — desktop & tablet ke atas */}
        <div className="hidden md:flex items-center gap-5">
          {navItems.map((item) => (
            <Link key={item.href} href={item.href} className={navLink}>
              {item.label}
            </Link>
          ))}
          {isAdmin && (
            <Link
              href="/admin"
              className="text-xs font-semibold px-2.5 py-1 bg-purple-100 text-purple-700 rounded-lg hover:bg-purple-200 transition-colors"
            >
              Admin
            </Link>
          )}
          {session?.user?.id && <NotificationBell userId={session.user.id} />}
          <button
            onClick={() => signOut({ callbackUrl: '/login' })}
            className="text-sm text-gray-400 hover:text-red-500 transition-colors"
          >
            Keluar
          </button>
        </div>

        {/* Bell + hamburger — mobile saja */}
        <div className="flex md:hidden items-center gap-3">
          {session?.user?.id && <NotificationBell userId={session.user.id} />}
          <button
            onClick={() => setMobileOpen((v) => !v)}
            className="p-1.5 -mr-1.5 text-gray-500 hover:text-brand-600 transition-colors"
            aria-label={mobileOpen ? 'Tutup menu' : 'Buka menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="w-6 h-6"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.8}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="w-6 h-6"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.8}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Sheet menu — mobile saja */}
      {mobileOpen && (
        <div className="md:hidden border-t border-gray-200 bg-white px-4 py-3">
          <div className="flex flex-col">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="py-2.5 text-sm font-medium text-gray-700 hover:text-brand-600 border-b border-gray-50 last:border-0"
              >
                {item.label}
              </Link>
            ))}
            {isAdmin && (
              <Link
                href="/admin"
                onClick={() => setMobileOpen(false)}
                className="mt-3 text-center text-sm font-semibold px-3 py-2 bg-purple-100 text-purple-700 rounded-lg hover:bg-purple-200 transition-colors"
              >
                Admin
              </Link>
            )}
            <button
              onClick={() => signOut({ callbackUrl: '/login' })}
              className="mt-3 py-2.5 text-sm text-gray-400 hover:text-red-500 transition-colors text-left"
            >
              Keluar
            </button>
          </div>
        </div>
      )}
    </nav>
  )
}
