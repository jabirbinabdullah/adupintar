import NextAuth from 'next-auth'
import { authOptions } from '@/lib/auth'

// [...nextauth] is a catch-all route — it handles every path under /api/auth/*
// e.g. /api/auth/signin, /api/auth/session, /api/auth/signout, /api/auth/callback/*
const handler = NextAuth(authOptions)

export { handler as GET, handler as POST }
