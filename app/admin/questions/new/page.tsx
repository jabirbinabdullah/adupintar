import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import QuestionForm from '../QuestionForm'

export default async function NewQuestionPage() {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const categories = await prisma.category.findMany({ orderBy: { name: 'asc' } })

  return (
    <NavbarWrapper>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Tambah Soal</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          <Link href="/admin" className="hover:text-brand-600">
            Admin
          </Link>{' '}
          ·{' '}
          <Link href="/admin/questions" className="hover:text-brand-600">
            Bank Soal
          </Link>{' '}
          · Tambah Baru
        </p>
      </div>
      <div className="max-w-2xl">
        <QuestionForm categories={categories} />
      </div>
    </NavbarWrapper>
  )
}
