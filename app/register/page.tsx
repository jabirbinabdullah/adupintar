'use client'

import { useState } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { GoogleIcon, FacebookIcon } from '@/components/OAuthIcons'

const OAUTH_ERRORS: Record<string, string> = {
  OAuthAccountNotLinked:
    'Email ini sudah terdaftar dengan metode login lain. Gunakan metode yang sama saat pertama mendaftar.',
  FacebookEmailRequired:
    'Facebook tidak memberikan akses email Anda. Pastikan email sudah terverifikasi di akun Facebook.',
  OAuthCallback: 'Gagal daftar via OAuth. Silakan coba lagi.',
  OAuthCreateAccount: 'Gagal membuat akun baru via OAuth. Silakan coba lagi.',
}

export default function RegisterPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const oauthErrorParam = searchParams?.get('error') ?? null

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(
    oauthErrorParam
      ? (OAUTH_ERRORS[oauthErrorParam] ?? 'Terjadi kesalahan saat mendaftar. Silakan coba lagi.')
      : ''
  )
  const [loading, setLoading] = useState(false)
  const [oauthLoading, setOauthLoading] = useState<'google' | 'facebook' | null>(null)

  const handleOAuth = async (provider: 'google' | 'facebook') => {
    setOauthLoading(provider)
    await signIn(provider, { callbackUrl: '/' })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password }),
    })

    setLoading(false)
    const data = await res.json()

    if (!res.ok) {
      const firstError = data.errors ? (Object.values(data.errors)[0] as string) : data.error
      setError(firstError || 'Terjadi kesalahan')
    } else {
      router.push('/login')
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
        <h1 className="text-2xl font-bold text-gray-900 mb-1">Daftar</h1>
        <p className="text-sm text-gray-500 mb-6">
          Sudah punya akun?{' '}
          <Link href="/login" className="text-brand-600 hover:underline">
            Masuk
          </Link>
        </p>

        {/* ─── Tombol OAuth ─────────────────────────────────────────────── */}
        <div className="space-y-3 mb-6">
          <button
            type="button"
            onClick={() => handleOAuth('google')}
            disabled={oauthLoading !== null}
            className="w-full flex items-center justify-center gap-3 py-2.5 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors"
          >
            <GoogleIcon />
            {oauthLoading === 'google' ? 'Mengarahkan...' : 'Daftar dengan Google'}
          </button>

          <button
            type="button"
            onClick={() => handleOAuth('facebook')}
            disabled={oauthLoading !== null}
            className="w-full flex items-center justify-center gap-3 py-2.5 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors"
          >
            <FacebookIcon />
            {oauthLoading === 'facebook' ? 'Mengarahkan...' : 'Daftar dengan Facebook'}
          </button>
        </div>

        {/* ─── Divider ──────────────────────────────────────────────────── */}
        <div className="relative mb-6">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-gray-200" />
          </div>
          <div className="relative flex justify-center text-xs">
            <span className="bg-white px-3 text-gray-400">atau daftar dengan email</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="name" className="block text-sm font-medium text-gray-700 mb-1">
              Nama
            </label>
            <input
              id="name"
              type="text"
              value={name}
              required
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
              placeholder="Nama lengkap"
            />
          </div>
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              required
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
              placeholder="nama@email.com"
            />
          </div>
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              required
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
              placeholder="Minimal 8 karakter"
            />
          </div>

          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || oauthLoading !== null}
            className="w-full py-2.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-semibold rounded-lg transition-colors"
          >
            {loading ? 'Memproses...' : 'Daftar'}
          </button>
        </form>
      </div>
    </div>
  )
}
