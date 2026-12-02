import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import PaketSoalManager from './PaketSoalManager'

export default async function PaketSoalPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const competition = await prisma.competition.findUnique({
    where: { id: params.id },
    include: {
      quiz: {
        include: {
          stages: {
            orderBy: { order: 'asc' },
            include: {
              questions: {
                orderBy: { order: 'asc' },
                include: { question: { include: { category: true } } },
              },
            },
          },
        },
      },
    },
  })
  if (!competition) notFound()

  const categories = await prisma.category.findMany({ orderBy: { name: 'asc' } })

  return (
    <NavbarWrapper>
      <div className="mb-5">
        <h1 className="text-xl font-bold text-gray-900">Paket Soal</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          <Link href="/admin" className="hover:text-brand-600">
            Admin
          </Link>{' '}
          ·{' '}
          <Link href="/admin/competitions" className="hover:text-brand-600">
            Kompetisi
          </Link>{' '}
          · <span className="text-gray-700">{competition.name}</span> · Paket Soal
        </p>
      </div>

      <PaketSoalManager
        competitionId={competition.id}
        competitionName={competition.name}
        quizId={competition.quizId}
        initialStages={
          competition.quiz?.stages.map((s) => ({
            ...s,
            questions: s.questions.map((sq) => ({
              ...sq,
              question: { ...sq.question, options: sq.question.options as string[] | null },
            })),
          })) ?? []
        }
        categories={categories}
      />
    </NavbarWrapper>
  )
}
