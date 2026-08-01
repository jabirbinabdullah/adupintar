import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import NavbarWrapper from '@/components/NavbarWrapper'
import ImportForm from './ImportForm'

export default async function ImportQuestionsPage() {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  return (
    <NavbarWrapper>
      <div className="max-w-2xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Import Soal dari XLSX</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            <Link href="/admin" className="hover:text-brand-600">
              Admin
            </Link>{' '}
            ·{' '}
            <Link href="/admin/questions" className="hover:text-brand-600">
              Bank Soal
            </Link>{' '}
            · Import
          </p>
        </div>
        <ImportForm />
      </div>
    </NavbarWrapper>
  )
}
