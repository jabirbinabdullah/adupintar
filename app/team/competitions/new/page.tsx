import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import NewCompetitionForm from '@/components/competitions/NewCompetitionForm'
import { getCompetitionQuota } from '@/lib/subscription'
import { listQuizzesForTeam } from '@/lib/teamQuizzes'

export default async function NewTeamCompetitionPage() {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')

  const team = await prisma.team.findUnique({
    where: { leaderId: session.user.id },
    select: { id: true, name: true, subscription: true },
  })
  if (!team) redirect('/team')

  const [quota, quizzes] = await Promise.all([
    getCompetitionQuota(team.id, team.subscription),
    listQuizzesForTeam(),
  ])

  return (
    <NavbarWrapper>
      <div className="max-w-lg">
        <h1 className="text-2xl font-bold text-gray-900">Buat Kompetisi {team.name}</h1>
        <p
          className={`text-sm mt-1 mb-6 ${quota.remaining === 0 ? 'text-red-600' : 'text-gray-500'}`}
        >
          {quota.limit === null
            ? 'Langganan Organizer: tanpa batas kompetisi.'
            : `Sisa kuota bulan ini: ${quota.remaining} dari ${quota.limit} kompetisi.`}
        </p>
        <div className="bg-white border border-gray-200 rounded-2xl p-6">
          <NewCompetitionForm teamQuizzes={quizzes} />
        </div>
      </div>
    </NavbarWrapper>
  )
}
