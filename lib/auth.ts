import type { NextAuthOptions } from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'
import GoogleProvider from 'next-auth/providers/google'
import FacebookProvider from 'next-auth/providers/facebook'
import { PrismaAdapter } from '@next-auth/prisma-adapter'
import bcrypt from 'bcryptjs'
import prisma from '@/lib/prisma'
import { rateLimit } from '@/lib/rateLimit'

// Exported so it can be unit-tested directly without fighting bcrypt mock interop
export async function authenticateUser(email: string, password: string) {
  if (!email || !password) return null
  const user = await prisma.user.findUnique({ where: { email } })
  if (!user) return null
  // User OAuth tidak memiliki password — tolak login via Credentials
  if (!user.password)
    throw new Error(
      'Akun ini terdaftar via Google/Facebook. Silakan login menggunakan tombol tersebut.'
    )
  const match = await bcrypt.compare(password, user.password)
  if (!match) return null
  if (user.banned)
    throw new Error('Akun Anda telah dinonaktifkan. Hubungi admin untuk informasi lebih lanjut.')
  return { id: user.id, email: user.email, name: user.name, role: user.role }
}

// PrismaAdapter menulis ke field standar NextAuth `image` & `emailVerified`, tapi
// model User di schema ini memakai `avatarUrl` dan tidak punya `emailVerified` sama
// sekali (lihat prisma/schema.prisma) — createUser/updateUser bawaan gagal dengan
// "Unknown argument `image`". Override kedua method itu saja untuk memetakan field;
// method lain (getUser, linkAccount, dst.) sudah cocok dengan schema apa adanya.
function buildAdapter() {
  const base = PrismaAdapter(prisma)
  return {
    ...base,
    createUser: async (data: { name?: string | null; email: string; image?: string | null }) => {
      const user = await prisma.user.create({
        data: { name: data.name ?? '', email: data.email, avatarUrl: data.image ?? null },
      })
      return { ...user, image: user.avatarUrl, emailVerified: null }
    },
    updateUser: async (data: {
      id: string
      name?: string | null
      email?: string
      image?: string | null
    }) => {
      const { id, image, name, email } = data
      const user = await prisma.user.update({
        where: { id },
        data: {
          ...(name != null ? { name } : {}),
          ...(email != null ? { email } : {}),
          ...(image !== undefined ? { avatarUrl: image } : {}),
        },
      })
      return { ...user, image: user.avatarUrl, emailVerified: null }
    },
  }
}

export const authOptions: NextAuthOptions = {
  // Prisma adapter diperlukan agar NextAuth bisa menyimpan akun OAuth ke database.
  // Tanpa ini, login Google/Facebook tidak bisa dikaitkan ke user yang sama di session berikutnya.
  adapter: buildAdapter() as NextAuthOptions['adapter'],

  providers: [
    // ─── Login email + password (tetap dipertahankan) ───────────────────────
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      authorize: async (credentials, req) => {
        const ip = (req?.headers?.['x-forwarded-for'] as string)?.split(',')[0] ?? 'unknown'
        const rl = await rateLimit(`login:${ip}`, 10, 60)
        if (!rl.success) throw new Error('Terlalu banyak percobaan login. Coba lagi dalam 1 menit.')
        return authenticateUser(credentials?.email ?? '', credentials?.password ?? '')
      },
    }),

    // ─── Google OAuth ────────────────────────────────────────────────────────
    // Butuh: GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET di .env
    // Setup: https://console.cloud.google.com → APIs & Services → Credentials
    // Authorized redirect URI: https://yourdomain.com/api/auth/callback/google
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
      allowDangerousEmailAccountLinking: true,
    }),

    // ─── Facebook OAuth ──────────────────────────────────────────────────────
    // Butuh: FACEBOOK_CLIENT_ID dan FACEBOOK_CLIENT_SECRET di .env
    // Setup: https://developers.facebook.com → My Apps → Add Product → Facebook Login
    // Valid OAuth Redirect URI: https://yourdomain.com/api/auth/callback/facebook
    FacebookProvider({
      clientId: process.env.FACEBOOK_CLIENT_ID ?? '',
      clientSecret: process.env.FACEBOOK_CLIENT_SECRET ?? '',
      // Izinkan link otomatis ke akun credentials jika email sama
      allowDangerousEmailAccountLinking: true,
    }),
  ],

  // Tetap gunakan JWT — session disimpan di cookie, bukan di tabel Session.
  // Dengan JWT + Prisma adapter, akun OAuth tetap disimpan di tabel Account
  // tapi session tidak memerlukan database lookup setiap request.
  session: { strategy: 'jwt' },

  callbacks: {
    // signIn() — dijalankan sebelum user diizinkan masuk.
    // Facebook phone-only account tidak mengembalikan email — blokir di sini
    // sebelum PrismaAdapter mencoba createUser dengan email null.
    async signIn({ account, profile }) {
      if (account?.provider === 'facebook' && !profile?.email) {
        return '/login?error=FacebookEmailRequired'
      }
      return true
    },

    // jwt() — dijalankan saat token dibuat/diperbarui.
    // Untuk OAuth user, `user.id` dan `user.role` perlu kita set dari database
    // karena provider tidak mengembalikan field custom seperti `role`.
    async jwt({ token, user, account }) {
      if (user) {
        // Sign-in pertama — isi token dari user object
        const u = user as { id: string; role?: string }
        token.id = u.id
        // `u.role` tersedia dari CredentialsProvider. Untuk OAuth, ambil dari DB.
        if (u.role) {
          token.role = u.role as 'USER' | 'ADMIN'
        } else {
          // OAuth user — ambil role dari database
          const dbUser = await prisma.user.findUnique({
            where: { id: u.id },
            select: { role: true, banned: true },
          })
          if (dbUser?.banned) throw new Error('Akun Anda telah dinonaktifkan.')
          token.role = (dbUser?.role ?? 'USER') as 'USER' | 'ADMIN'
        }
        // Simpan provider di token agar bisa ditampilkan di UI jika perlu
        if (account) token.provider = account.provider
      } else if (token.id) {
        // Setiap refresh token — re-cek status banned dari DB agar ban langsung berlaku
        // tanpa menunggu sesi berakhir.
        const dbUser = await prisma.user.findUnique({
          where: { id: token.id },
          select: { banned: true },
        })
        if (dbUser?.banned) throw new Error('Akun Anda telah dinonaktifkan.')
      }
      return token
    },

    // session() — dijalankan saat session dibaca oleh getServerSession / useSession.
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id
        session.user.role = token.role
      }
      return session
    },
  },

  pages: {
    signIn: '/login',
    error: '/login',
  },
}
