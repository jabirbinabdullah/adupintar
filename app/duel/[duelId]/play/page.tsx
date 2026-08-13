import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import DuelPlayStarter from './DuelPlayStarter'

export default async function DuelPlayPage({ params }: { params: Promise<{ duelId: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')

  const { duelId } = await params

  const duel = await prisma.duel.findUnique({
    where: { id: duelId },
    select: {
      id: true,
      challengerId: true,
      opponentId: true,
      quiz: { select: { id: true, name: true } },
    },
  })
  if (!duel) notFound()
  if (session.user.id !== duel.challengerId && session.user.id !== duel.opponentId) notFound()

  return (
    <NavbarWrapper>
      <DuelPlayStarter duelId={duel.id} quizId={duel.quiz.id} quizName={duel.quiz.name} />
    </NavbarWrapper>
  )
}
