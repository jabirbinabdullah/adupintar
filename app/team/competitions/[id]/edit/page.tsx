import { getServerSession } from 'next-auth'
import { notFound, redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import EditCompetitionForm from '@/components/competitions/EditCompetitionForm'
import { canManageCompetition } from '@/lib/competitionAccess'
import { listQuizzesForTeam } from '@/lib/teamQuizzes'

export default async function EditTeamCompetitionPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')
  if (!(await canManageCompetition(session.user, id))) notFound()

  const [competition, publicQuizzes] = await Promise.all([
    prisma.competition.findUnique({
      where: { id },
      include: { quiz: { select: { id: true, name: true, _count: { select: { stages: true } } } } },
    }),
    listQuizzesForTeam(),
  ])
  if (!competition) notFound()
  const backHref = `/team/competitions/${id}`
  if (competition.status === 'FINISHED') redirect(backHref)

  // Paket yang sudah terpasang tetap ditampilkan walau kini tidak lagi publik,
  // supaya menyimpan form tidak diam-diam menggantinya.
  const { quiz, ...rest } = competition
  const quizzes =
    quiz && !publicQuizzes.some((q) => q.id === quiz.id) ? [quiz, ...publicQuizzes] : publicQuizzes

  return (
    <NavbarWrapper>
      <div className="max-w-lg">
        <h1 className="text-2xl font-bold text-gray-900 mb-6">Edit Kompetisi</h1>
        <div className="bg-white border border-gray-200 rounded-2xl p-6">
          <EditCompetitionForm competition={rest} backHref={backHref} teamQuizzes={quizzes} />
        </div>
      </div>
    </NavbarWrapper>
  )
}
