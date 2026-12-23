import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import NavbarWrapper from '@/components/NavbarWrapper'
import NewCompetitionForm from '@/components/competitions/NewCompetitionForm'

export default async function NewCompetitionPage() {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')
  if (session.user.role !== 'ADMIN') redirect('/')

  return (
    <NavbarWrapper>
      <div className="max-w-lg">
        <h1 className="text-2xl font-bold text-gray-900 mb-6">Buat Kompetisi Baru</h1>
        <div className="bg-white border border-gray-200 rounded-2xl p-6">
          <NewCompetitionForm />
        </div>
      </div>
    </NavbarWrapper>
  )
}
