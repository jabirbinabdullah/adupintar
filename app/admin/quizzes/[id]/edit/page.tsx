import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import QuizEditor from './QuizEditor'

export default async function EditQuizPage({ params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const [quiz, categories] = await Promise.all([
    prisma.quiz.findUnique({
      where: { id: params.id },
      include: {
        questions: {
          orderBy: { order: 'asc' },
          include: { question: { include: { category: true } } },
        },
      },
    }),
    prisma.category.findMany({ orderBy: { name: 'asc' } }),
  ])
  if (!quiz) notFound()

  // Ambil soal bank untuk panel kiri (exclude yang sudah ada)
  const inQuizIds = quiz.questions.map((qq) => qq.questionId)
  const rawBank = await prisma.question.findMany({
    where: { archived: false, id: { notIn: inQuizIds } },
    include: { category: true },
    orderBy: { createdAt: 'desc' },
    take: 50,
  })
  const bankQuestions = rawBank.map((q) => ({ ...q, options: q.options as string[] | null }))

  return (
    <NavbarWrapper>
      <div className="mb-4">
        <h1 className="text-xl font-bold text-gray-900">Edit Paket: {quiz.name}</h1>
        <p className="text-sm text-gray-500">
          <Link href="/admin" className="hover:text-brand-600">Admin</Link> ·{' '}
          <Link href="/admin/quizzes" className="hover:text-brand-600">Paket Kuis</Link> · Edit ·{' '}
          <Link href={`/admin/quizzes/${quiz.id}/preview`} className="text-brand-600 hover:underline">Pratinjau →</Link>
        </p>
      </div>
      <QuizEditor
        quiz={quiz}
        initialBankQuestions={bankQuestions}
        categories={categories}
      />
    </NavbarWrapper>
  )
}
