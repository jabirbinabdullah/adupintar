import type { Metadata } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import SessionProviderWrapper from '@/components/SessionProviderWrapper'
import '../styles/globals.css'

export const metadata: Metadata = {
  title: 'Adu Pintar',
  description: 'Platform kuis multiplayer dan manajemen kompetisi',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Pre-fetch session on the server so the client doesn't flash unauthenticated state
  const session = await getServerSession(authOptions)

  return (
    <html lang="id">
      <body>
        <SessionProviderWrapper session={session}>
          {children}
        </SessionProviderWrapper>
      </body>
    </html>
  )
}
