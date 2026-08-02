import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import AttemptRunner from './AttemptRunner'

export default async function AttemptPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')

  const { id } = await params

  const attempt = await prisma.assessmentAttempt.findUnique({
    where: { assessmentId_userId: { assessmentId: id, userId: session.user.id } },
    select: { id: true },
  })

  if (!attempt) redirect(`/assessments/${id}`)

  return (
    <NavbarWrapper>
      <AttemptRunner attemptId={attempt.id} assessmentId={id} />
    </NavbarWrapper>
  )
}
