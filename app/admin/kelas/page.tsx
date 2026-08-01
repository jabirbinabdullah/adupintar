import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import Link from 'next/link'
import KelasManager from './KelasManager'

export default async function KelasPage() {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const [kelasList, schools] = await Promise.all([
    prisma.kelas.findMany({
      orderBy: [{ gradeLevel: 'asc' }, { name: 'asc' }],
      include: {
        school: { select: { id: true, name: true } },
        _count: { select: { students: true } },
      },
    }),
    prisma.school.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }),
  ])

  return (
    <NavbarWrapper>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Kelas</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            <Link href="/admin" className="hover:text-brand-600">
              Admin
            </Link>{' '}
            · Kelas
          </p>
        </div>
      </div>
      {schools.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
          Belum ada sekolah.{' '}
          <Link href="/admin/schools" className="text-brand-600 hover:underline">
            Tambahkan sekolah
          </Link>{' '}
          terlebih dahulu sebelum membuat kelas.
        </div>
      ) : (
        <KelasManager initialKelasList={kelasList} schools={schools} />
      )}
    </NavbarWrapper>
  )
}
