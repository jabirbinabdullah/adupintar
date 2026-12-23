import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import StatusBadge from '@/components/StatusBadge'
import {
  finalizeExpiredAttempts,
  finishedAttemptWhere,
  pendingGradingWhere,
} from '@/lib/assessment'

export default async function AssessmentGradingPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const { id } = await params

  const assessment = await prisma.assessment.findUnique({
    where: { id },
    select: { id: true, title: true },
  })
  if (!assessment) notFound()

  await finalizeExpiredAttempts(id)

  const shortAnswerQuestions = await prisma.assessmentQuestion.findMany({
    where: { assessmentId: id, question: { type: 'SHORT_ANSWER' } },
    orderBy: { order: 'asc' },
    include: { question: { select: { id: true, content: true, points: true } } },
  })

  const counts = await Promise.all(
    shortAnswerQuestions.map(async (aq) => {
      const [total, pending] = await Promise.all([
        prisma.assessmentAnswer.count({
          where: {
            questionId: aq.questionId,
            answer: { not: null },
            attempt: finishedAttemptWhere(id),
          },
        }),
        prisma.assessmentAnswer.count({
          where: { questionId: aq.questionId, ...pendingGradingWhere(id) },
        }),
      ])
      return { total, pending }
    })
  )

  return (
    <NavbarWrapper>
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
          <Link href={`/admin/assessments/${id}/edit`} className="hover:text-brand-600">
            {assessment.title}
          </Link>{' '}
          · Penilaian
        </p>
        <h1 className="text-2xl font-bold text-gray-900">Penilaian Isian Singkat</h1>
      </div>

      {shortAnswerQuestions.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
          Ujian ini tidak punya soal Isian Singkat — tidak ada yang perlu dinilai manual.
        </div>
      ) : (
        <div className="space-y-3">
          {shortAnswerQuestions.map((aq, idx) => {
            const { total, pending } = counts[idx]
            const maxPoints = aq.points ?? aq.question.points
            return (
              <Link
                key={aq.question.id}
                href={`/admin/assessments/${id}/grading/${aq.question.id}`}
                className="block bg-white border border-gray-200 hover:border-brand-300 rounded-xl p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm text-gray-800 flex-1">{aq.question.content}</p>
                  <StatusBadge
                    status={pending > 0 ? 'GRADING_PENDING' : 'GRADING_CORRECT'}
                    label={pending > 0 ? `${pending} menunggu` : 'Selesai dinilai'}
                    variant="tag"
                    className="flex-shrink-0"
                  />
                </div>
                <p className="text-xs text-gray-400 mt-1">
                  {total} jawaban masuk · maksimal {maxPoints} poin
                </p>
              </Link>
            )
          })}
        </div>
      )}
    </NavbarWrapper>
  )
}
