import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import GenerateForm from './GenerateForm'

export default async function GenerateQuestionsPage() {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const categories = await prisma.category.findMany({ orderBy: { name: 'asc' } })

  return (
    <NavbarWrapper>
      <div className="max-w-3xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Generate Soal dengan AI</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            <Link href="/admin" className="hover:text-brand-600">
              Admin
            </Link>{' '}
            ·{' '}
            <Link href="/admin/questions" className="hover:text-brand-600">
              Bank Soal
            </Link>{' '}
            · Generate AI
          </p>
        </div>
        <GenerateForm
          categories={categories.map((c) => ({ id: c.id, name: c.name, icon: c.icon }))}
        />
      </div>
    </NavbarWrapper>
  )
}
