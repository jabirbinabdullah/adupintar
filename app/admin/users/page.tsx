import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import UserTable from './UserTable'

export default async function AdminUsersPage() {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const users = await prisma.user.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      banned: true,
      createdAt: true,
      avatarUrl: true,
      _count: { select: { registrations: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })

  // Serialisasi tanggal agar bisa diteruskan ke Client Component
  const serialized = users.map((u) => ({ ...u, createdAt: u.createdAt.toISOString() }))

  return (
    <NavbarWrapper wide>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Link
              href="/admin"
              className="text-sm text-gray-400 hover:text-brand-600 transition-colors"
            >
              ← Dashboard
            </Link>
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Manajemen User</h1>
          <p className="text-sm text-gray-500 mt-1">
            {users.length} user terdaftar · {users.filter((u) => u.banned).length} dibanned
          </p>
        </div>
      </div>

      <UserTable initialUsers={serialized} currentUserId={session.user.id} />
    </NavbarWrapper>
  )
}
