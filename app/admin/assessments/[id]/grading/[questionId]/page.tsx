import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import { finalizeExpiredAttempts, finishedAttemptWhere } from '@/lib/assessment'
import ShortAnswerGrading from './ShortAnswerGrading'

export default async function QuestionGradingPage({
  params,
}: {
  params: Promise<{ id: string; questionId: string }>
}) {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const { id, questionId } = await params

  const [assessment, assessmentQuestion] = await Promise.all([
    prisma.assessment.findUnique({ where: { id }, select: { id: true, title: true } }),
    prisma.assessmentQuestion.findUnique({
      where: { assessmentId_questionId: { assessmentId: id, questionId } },
      include: { question: true },
    }),
  ])
  if (!assessment || !assessmentQuestion || assessmentQuestion.question.type !== 'SHORT_ANSWER') {
    notFound()
  }

  const maxPoints = assessmentQuestion.points ?? assessmentQuestion.question.points

  await finalizeExpiredAttempts(id)

  const answers = await prisma.assessmentAnswer.findMany({
    where: { questionId, answer: { not: null }, attempt: finishedAttemptWhere(id) },
    orderBy: { attempt: { startedAt: 'asc' } },
    include: {
      attempt: {
        select: {
          id: true,
          user: { select: { name: true, kelas: { select: { name: true, nickname: true } } } },
        },
      },
    },
  })

  return (
    <NavbarWrapper wide>
      <div className="mb-6">
        <p className="text-sm text-gray-500 mb-1">
          <Link href="/admin" className="hover:text-brand-600">
            Admin
          </Link>{' '}
          ·{' '}
          <Link href="/admin/assessments" className="hover:text-brand-600">
            Ujian
          </Link>{' '}
          ·{' '}
          <Link href={`/admin/assessments/${id}/grading`} className="hover:text-brand-600">
            {assessment.title}
          </Link>{' '}
          · Penilaian
        </p>
        <h1 className="text-xl font-bold text-gray-900">{assessmentQuestion.question.content}</h1>
        {assessmentQuestion.question.correctAnswer && (
          <p className="text-sm text-gray-500 mt-1">
            Kunci/rubrik jawaban:{' '}
            <strong className="text-gray-700">{assessmentQuestion.question.correctAnswer}</strong>
          </p>
        )}
      </div>

      <ShortAnswerGrading
        assessmentId={id}
        questionId={questionId}
        maxPoints={maxPoints}
        answers={answers.map((a) => ({
          attemptId: a.attempt.id,
          studentName: a.attempt.user.name,
          kelasName: a.attempt.user.kelas?.nickname ?? a.attempt.user.kelas?.name ?? '-',
          answer: a.answer ?? '',
          pointsAwarded: a.pointsAwarded,
        }))}
      />
    </NavbarWrapper>
  )
}
