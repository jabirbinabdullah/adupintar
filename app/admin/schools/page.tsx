import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import Link from 'next/link'
import SchoolManager from './SchoolManager'

export default async function SchoolsPage() {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const schools = await prisma.school.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { kelasList: true } } },
  })

  return (
    <NavbarWrapper>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Sekolah</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            <Link href="/admin" className="hover:text-brand-600">
              Admin
            </Link>{' '}
            · Sekolah
          </p>
        </div>
      </div>
      <SchoolManager initialSchools={schools} />
    </NavbarWrapper>
  )
}
