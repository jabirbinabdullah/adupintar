import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import QuestionForm from '../../QuestionForm'
import QuestionStats from '../../QuestionStats'

export default async function EditQuestionPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const [question, categories] = await Promise.all([
    prisma.question.findUnique({ where: { id: params.id } }),
    prisma.category.findMany({ orderBy: { name: 'asc' } }),
  ])
  if (!question) notFound()

  return (
    <NavbarWrapper>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Edit Soal</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          <Link href="/admin" className="hover:text-brand-600">
            Admin
          </Link>{' '}
          ·{' '}
          <Link href="/admin/questions" className="hover:text-brand-600">
            Bank Soal
          </Link>{' '}
          · Edit
        </p>
      </div>
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        <div className="w-full lg:max-w-2xl">
          <QuestionForm
            categories={categories}
            initial={{
              id: question.id,
              content: question.content,
              type: question.type,
              options: question.options as string[] | undefined,
              correctAnswer: question.correctAnswer,
              explanation: question.explanation ?? undefined,
              difficulty: question.difficulty,
              points: question.points,
              categoryId: question.categoryId,
              tags: question.tags,
              imageUrl: question.imageUrl,
            }}
          />
        </div>
        <div className="w-full lg:w-80 lg:flex-shrink-0">
          <QuestionStats questionId={question.id} />
        </div>
      </div>
    </NavbarWrapper>
  )
}
