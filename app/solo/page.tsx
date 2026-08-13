import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'

export default async function SoloPage() {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')

  const [quizzes, inProgressAttempts] = await Promise.all([
    prisma.quiz.findMany({
      orderBy: { createdAt: 'desc' },
      include: { stages: { select: { _count: { select: { questions: true } } } } },
    }),
    prisma.quizAttempt.findMany({
      where: { userId: session.user.id, duelId: null, status: 'IN_PROGRESS' },
      include: { quiz: { select: { id: true, name: true } } },
    }),
  ])

  const playable = quizzes
    .map((q) => ({
      ...q,
      totalQuestions: q.stages.reduce((sum, s) => sum + s._count.questions, 0),
    }))
    .filter((q) => q.totalQuestions > 0)

  return (
    <NavbarWrapper>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Kuis Solo</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          Main sendiri, kapan saja — tidak perlu menunggu pemain lain
        </p>
      </div>

      {inProgressAttempts.length > 0 && (
        <div className="mb-6">
          <h2 className="text-sm font-semibold text-gray-700 mb-2">Lanjutkan</h2>
          <div className="space-y-2">
            {inProgressAttempts.map((a) => (
              <Link
                key={a.id}
                href={`/solo/${a.quiz.id}`}
                className="block bg-brand-50 border border-brand-200 rounded-xl p-4 hover:border-brand-400 transition-colors"
              >
                <p className="font-medium text-gray-900">{a.quiz.name}</p>
                <p className="text-xs text-brand-600 mt-0.5">Sedang berjalan — lanjutkan di sini</p>
              </Link>
            ))}
          </div>
        </div>
      )}

      {playable.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
          Belum ada kuis yang bisa dimainkan.
        </div>
      ) : (
        <div className="space-y-3">
          {playable.map((quiz) => (
            <div
              key={quiz.id}
              className="flex items-center justify-between gap-3 bg-white border border-gray-200 rounded-xl p-4 hover:border-brand-300 hover:shadow-sm transition-all"
            >
              <div className="min-w-0">
                <p className="font-medium text-gray-900 truncate">{quiz.name}</p>
                {quiz.description && (
                  <p className="text-xs text-gray-500 mt-0.5 line-clamp-1">{quiz.description}</p>
                )}
                <p className="text-xs text-gray-400 mt-0.5">{quiz.totalQuestions} soal</p>
              </div>
              <Link
                href={`/solo/${quiz.id}`}
                className="flex-shrink-0 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                Mulai Solo
              </Link>
            </div>
          ))}
        </div>
      )}
    </NavbarWrapper>
  )
}
