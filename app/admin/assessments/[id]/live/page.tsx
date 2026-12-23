import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { assessmentHasShortAnswer } from '@/lib/assessment'
import NavbarWrapper from '@/components/NavbarWrapper'
import LiveHostRunner from './LiveHostRunner'

export default async function AssessmentLivePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const { id } = await params

  const assessment = await prisma.assessment.findUnique({
    where: { id },
    select: { id: true, title: true, status: true, _count: { select: { questions: true } } },
  })
  if (!assessment) notFound()

  const hasShortAnswer = await assessmentHasShortAnswer(id)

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
          ·{' '}
          <Link href={`/admin/assessments/${id}/edit`} className="hover:text-brand-600">
            {assessment.title}
          </Link>{' '}
          · Sesi Live
        </p>
        <h1 className="text-2xl font-bold text-gray-900">Sesi Live: {assessment.title}</h1>
      </div>

      {assessment.status !== 'PUBLISHED' ? (
        <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4 text-sm text-yellow-800 max-w-lg">
          Ujian ini belum dipublikasikan. Publikasikan dulu lewat halaman edit sebelum memulai sesi
          live.
        </div>
      ) : assessment._count.questions === 0 ? (
        <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4 text-sm text-yellow-800 max-w-lg">
          Ujian ini belum punya soal.
        </div>
      ) : hasShortAnswer ? (
        <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4 text-sm text-yellow-800 max-w-lg">
          Ujian ini berisi soal Isian Singkat, yang belum didukung sesi live. Siswa tetap bisa
          mengerjakannya lewat mode biasa.
        </div>
      ) : (
        <LiveHostRunner assessmentId={id} />
      )}
    </NavbarWrapper>
  )
}
