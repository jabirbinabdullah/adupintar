import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import SoloRunner from './SoloRunner'

export default async function SoloQuizPage({ params }: { params: Promise<{ quizId: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')

  const { quizId } = await params

  const quiz = await prisma.quiz.findUnique({
    where: { id: quizId },
    select: { id: true, name: true },
  })
  if (!quiz) notFound()

  return (
    <NavbarWrapper>
      <SoloRunner quizId={quiz.id} quizName={quiz.name} />
    </NavbarWrapper>
  )
}
