import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import { Star, Sparkles, Users } from '@/components/icons'
import QuizRatingForm from './QuizRatingForm'

export default async function DiscoverQuizDetailPage({
  params,
}: {
  params: Promise<{ quizId: string }>
}) {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')

  const { quizId } = await params

  const quiz = await prisma.quiz.findUnique({
    where: { id: quizId },
    include: {
      createdBy: { select: { name: true } },
      _count: { select: { attempts: true, stages: true } },
      ratings: { where: { userId: session.user.id } },
    },
  })

  // Kuis privat atau yang sudah di-flag admin tidak boleh diakses lewat
  // discovery, kecuali oleh pemiliknya sendiri atau admin (sama-sama butuh
  // melihat status moderasinya).
  const isOwnerOrAdmin = quiz?.createdById === session.user.id || session.user.role === 'ADMIN'
  if (!quiz || (!quiz.isPublic && !isOwnerOrAdmin) || (quiz.isFlagged && !isOwnerOrAdmin)) {
    notFound()
  }

  const myRating = quiz.ratings[0] ?? null

  return (
    <NavbarWrapper>
      <div className="bg-white border border-gray-200 rounded-2xl p-6 mb-6">
        <div className="flex items-start justify-between gap-3 mb-2">
          <h1 className="text-xl font-bold text-gray-900">{quiz.name}</h1>
          {quiz.editorsPick && (
            <span className="flex items-center gap-1 text-xs font-medium text-amber-600 bg-amber-50 px-2 py-0.5 rounded-lg flex-shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
              Pilihan Editor
            </span>
          )}
        </div>
        {quiz.description && <p className="text-sm text-gray-600 mb-4">{quiz.description}</p>}
        <div className="flex items-center gap-4 text-sm text-gray-500">
          <span className="flex items-center gap-1">
            <Star className="w-4 h-4 text-amber-400" />
            {quiz.ratingCount > 0
              ? `${quiz.ratingAvg.toFixed(1)} dari ${quiz.ratingCount} rating`
              : 'Belum ada rating'}
          </span>
          <span className="flex items-center gap-1">
            <Users className="w-4 h-4" />
            {quiz._count.attempts} kali dimainkan
          </span>
          <span>{quiz._count.stages} tahap</span>
        </div>
        <p className="text-xs text-gray-400 mt-2">Dibuat oleh {quiz.createdBy.name}</p>
        {!quiz.isPublic && (
          <p className="text-xs text-amber-600 mt-2">
            Kuis ini belum publik — hanya Anda (pemilik) atau admin yang bisa melihat halaman ini.
          </p>
        )}
        {quiz.isFlagged && (
          <p className="text-xs text-red-500 mt-1">
            Kuis ini disembunyikan dari discovery oleh admin.
          </p>
        )}

        <Link
          href={`/solo/${quiz.id}`}
          className="mt-5 inline-block px-6 py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-lg transition-colors"
        >
          Mulai Kuis
        </Link>
      </div>

      <div className="bg-white border border-gray-200 rounded-2xl p-6">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-4">
          Beri Rating
        </h2>
        <QuizRatingForm
          quizId={quiz.id}
          initialRating={myRating?.rating ?? null}
          initialComment={myRating?.comment ?? ''}
        />
      </div>
    </NavbarWrapper>
  )
}
