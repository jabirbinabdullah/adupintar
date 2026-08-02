import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import NavbarWrapper from '@/components/NavbarWrapper'
import NewAssessmentForm from './NewAssessmentForm'

export default async function NewAssessmentPage() {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  return (
    <NavbarWrapper>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Ujian Baru</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          <Link href="/admin" className="hover:text-brand-600">
            Admin
          </Link>{' '}
          ·{' '}
          <Link href="/admin/assessments" className="hover:text-brand-600">
            Ujian
          </Link>{' '}
          · Buat Baru
        </p>
      </div>
      <div className="max-w-lg">
        <NewAssessmentForm />
      </div>
    </NavbarWrapper>
  )
}
