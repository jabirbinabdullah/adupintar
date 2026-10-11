import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import QuizDiscoveryToggles from '@/components/QuizDiscoveryToggles'

export default async function QuizzesPage() {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const quizzes = await prisma.quiz.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      _count: { select: { stages: true } },
      createdBy: { select: { name: true } },
    },
  })

  return (
    <NavbarWrapper wide>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Paket Kuis</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            <Link href="/admin" className="hover:text-brand-600">
              Admin
            </Link>{' '}
            · Paket Kuis
          </p>
        </div>
        <Link
          href="/admin/quizzes/new"
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-lg transition-colors"
        >
          + Buat Paket
        </Link>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 uppercase text-xs border-b border-gray-200">
              <tr>
                {['Nama', 'Soal', 'Acak?', 'Dibuat oleh', 'Discovery', 'Tindakan'].map((h) => (
                  <th key={h} className="px-4 py-3 text-left font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {quizzes.map((quiz) => (
                <tr key={quiz.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900">{quiz.name}</p>
                    {quiz.description && (
                      <p className="text-xs text-gray-400 mt-0.5 line-clamp-1">
                        {quiz.description}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-600">{quiz._count.stages} tahap</td>
                  <td className="px-4 py-3 text-gray-500">
                    {quiz.shuffleQuestions ? '✓ Ya' : '– Tidak'}
                  </td>
                  <td className="px-4 py-3 text-gray-500">{quiz.createdBy.name}</td>
                  <td className="px-4 py-3">
                    <QuizDiscoveryToggles
                      quizId={quiz.id}
                      initialPublic={quiz.isPublic}
                      initialEditorsPick={quiz.editorsPick}
                      initialFlagged={quiz.isFlagged}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-3">
                      <Link
                        href={`/admin/quizzes/${quiz.id}/edit`}
                        className="text-xs font-medium text-brand-600 hover:underline"
                      >
                        Edit Soal
                      </Link>
                      <Link
                        href={`/admin/quizzes/${quiz.id}/preview`}
                        className="text-xs font-medium text-gray-500 hover:underline"
                      >
                        Pratinjau
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
              {quizzes.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-gray-400">
                    Belum ada paket kuis.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </NavbarWrapper>
  )
}
