import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import EditCompetitionForm from '@/components/competitions/EditCompetitionForm'

type Props = { params: Promise<{ id: string }> }

export default async function EditCompetitionPage(props: Props) {
  const params = await props.params
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')
  if (session.user.role !== 'ADMIN') redirect('/')

  const competition = await prisma.competition.findUnique({ where: { id: params.id } })
  if (!competition) notFound()
  if (competition.status === 'FINISHED') redirect('/admin/competitions')

  return (
    <NavbarWrapper>
      <div className="max-w-xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Edit Kompetisi</h1>
          <p className="text-sm text-gray-500 mt-0.5">{competition.name}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-6">
          <EditCompetitionForm competition={competition} backHref="/admin/competitions" />
        </div>
      </div>
    </NavbarWrapper>
  )
}
