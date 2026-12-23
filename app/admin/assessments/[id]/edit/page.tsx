import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import AssessmentEditor from './AssessmentEditor'

export default async function EditAssessmentPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const { id } = await params

  const [assessment, categories, kelasList] = await Promise.all([
    prisma.assessment.findUnique({
      where: { id },
      include: {
        questions: {
          orderBy: { order: 'asc' },
          include: { question: { include: { category: true } } },
        },
        targets: { select: { kelasId: true } },
      },
    }),
    prisma.category.findMany({ orderBy: { name: 'asc' } }),
    prisma.kelas.findMany({
      orderBy: [{ gradeLevel: 'asc' }, { name: 'asc' }],
      include: { school: { select: { name: true } } },
    }),
  ])

  if (!assessment) notFound()

  const inAssessmentIds = assessment.questions.map((aq) => aq.question.id)
  const bankQuestions = await prisma.question.findMany({
    where: {
      archived: false,
      type: { in: ['MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER'] },
      id: { notIn: inAssessmentIds.length > 0 ? inAssessmentIds : undefined },
    },
    include: { category: true },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })

  return (
    <NavbarWrapper>
      <div className="mb-4">
        <p className="text-sm text-gray-500 mb-1">
          <Link href="/admin" className="hover:text-brand-600">
            Admin
          </Link>{' '}
          ·{' '}
          <Link href="/admin/assessments" className="hover:text-brand-600">
            Ujian
          </Link>{' '}
          · Edit
        </p>
        <h1 className="text-2xl font-bold text-gray-900">{assessment.title}</h1>
      </div>
      <AssessmentEditor
        assessment={{
          id: assessment.id,
          title: assessment.title,
          description: assessment.description,
          type: assessment.type,
          status: assessment.status,
          windowStart: assessment.windowStart.toISOString(),
          windowEnd: assessment.windowEnd.toISOString(),
          durationMinutes: assessment.durationMinutes,
          shuffleQuestions: assessment.shuffleQuestions,
          shuffleOptions: assessment.shuffleOptions,
          blockCopyPaste: assessment.blockCopyPaste,
          detectTabSwitch: assessment.detectTabSwitch,
        }}
        initialQuestions={assessment.questions.map((aq) => ({
          id: aq.question.id,
          content: aq.question.content,
          type: aq.question.type,
          difficulty: aq.question.difficulty,
          points: aq.points ?? aq.question.points,
          category: aq.question.category,
        }))}
        initialBankQuestions={bankQuestions.map((q) => ({
          id: q.id,
          content: q.content,
          type: q.type,
          difficulty: q.difficulty,
          points: q.points,
          category: q.category,
        }))}
        categories={categories}
        kelasList={kelasList.map((k) => ({
          id: k.id,
          name: k.name,
          nickname: k.nickname,
          schoolName: k.school.name,
        }))}
        initialTargetKelasIds={assessment.targets.map((t) => t.kelasId)}
      />
    </NavbarWrapper>
  )
}
