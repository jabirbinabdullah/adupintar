'use client'

import { SessionProvider } from 'next-auth/react'
import type { Session } from 'next-auth'

type Props = {
  children: React.ReactNode
  session: Session | null
}

// Thin wrapper so the Server Component layout can pass a session to the
// client-side SessionProvider without the layout itself being a Client Component
export default function SessionProviderWrapper({ children, session }: Props) {
  return <SessionProvider session={session}>{children}</SessionProvider>
}
