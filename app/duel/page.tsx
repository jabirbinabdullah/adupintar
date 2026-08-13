import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import { getDuelInboxForUser } from '@/lib/duel'
import DuelInboxList from './DuelInboxList'
import ChallengeForm from './ChallengeForm'

export default async function DuelPage() {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')

  const userId = session.user.id

  const [inbox, following, quizzes] = await Promise.all([
    getDuelInboxForUser(userId),
    prisma.follow.findMany({ where: { followerId: userId }, select: { followingId: true } }),
    prisma.quiz.findMany({
      orderBy: { createdAt: 'desc' },
      include: { stages: { select: { _count: { select: { questions: true } } } } },
    }),
  ])

  const followingIds = following.map((f) => f.followingId)
  const mutualFollowers =
    followingIds.length > 0
      ? await prisma.follow.findMany({
          where: { followerId: { in: followingIds }, followingId: userId },
          select: { follower: { select: { id: true, name: true } } },
        })
      : []
  const friends = mutualFollowers.map((f) => f.follower)

  const playableQuizzes = quizzes
    .map((q) => ({
      id: q.id,
      name: q.name,
      totalQuestions: q.stages.reduce((sum, s) => sum + s._count.questions, 0),
    }))
    .filter((q) => q.totalQuestions > 0)

  return (
    <NavbarWrapper>
      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Duel</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Tantang teman main kuis, giliran bergantian
          </p>
        </div>
        <ChallengeForm friends={friends} quizzes={playableQuizzes} />
      </div>

      <DuelInboxList inbox={inbox} currentUserId={userId} />
    </NavbarWrapper>
  )
}
