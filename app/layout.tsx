import type { Metadata, Viewport } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import SessionProviderWrapper from '@/components/SessionProviderWrapper'
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister'
import InstallPromptCapture from '@/components/InstallPromptCapture'
import '../styles/globals.css'

export const metadata: Metadata = {
  title: 'Adu Pintar',
  description: 'Platform kuis multiplayer dan manajemen kompetisi',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Adu Pintar',
  },
  icons: {
    apple: '/icons/icon-192.svg',
  },
}

export const viewport: Viewport = {
  themeColor: '#2563eb',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Pre-fetch session on the server so the client doesn't flash unauthenticated state
  const session = await getServerSession(authOptions)

  return (
    <html lang="id">
      <body>
        <SessionProviderWrapper session={session}>{children}</SessionProviderWrapper>
        <ServiceWorkerRegister />
        <InstallPromptCapture />
      </body>
    </html>
  )
}
