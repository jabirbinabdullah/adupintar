import React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/router'

type Props = { children: React.ReactNode }

export default function Layout({ children }: Props) {
  const router = useRouter()

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.push('/login')
  }

  const navLink = 'text-gray-600 hover:text-brand-600 text-sm font-medium transition-colors'

  return (
    <div className="min-h-screen flex flex-col">
      <nav className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link href="/" className="font-bold text-brand-600 text-lg tracking-tight">
            Adu Pintar
          </Link>
          <div className="flex items-center gap-5">
            <Link href="/" className={navLink}>
              Kuis
            </Link>
            <Link href="/competitions" className={navLink}>
              Kompetisi
            </Link>
            <Link href="/profile" className={navLink}>
              Profil
            </Link>
            <button
              onClick={handleLogout}
              className="text-sm text-gray-400 hover:text-red-500 transition-colors"
            >
              Keluar
            </button>
          </div>
        </div>
      </nav>
      <main className="flex-1 max-w-4xl mx-auto w-full px-4 py-8">{children}</main>
    </div>
  )
}
