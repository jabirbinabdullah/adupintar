import 'next-auth'
import 'next-auth/jwt'

// Extend NextAuth's built-in types to include our custom fields
declare module 'next-auth' {
  interface Session {
    user: {
      id: string
      email: string
      name: string
      role: 'USER' | 'ADMIN'
    }
  }

  interface User {
    id: string
    email: string
    name: string
    role: 'USER' | 'ADMIN'
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id: string
    role: 'USER' | 'ADMIN'
  }
}
