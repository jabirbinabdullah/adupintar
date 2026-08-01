import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'

const diffColor: Record<string, string> = {
  EASY: 'bg-green-100 text-green-700',
  MEDIUM: 'bg-yellow-100 text-yellow-700',
  HARD: 'bg-red-100 text-red-700',
}
const diffLabel: Record<string, string> = { EASY: 'Mudah', MEDIUM: 'Sedang', HARD: 'Sulit' }
const stageTypeLabel: Record<string, string> = {
  WAJIB: 'Wajib',
  REBUTAN: 'Rebutan',
  LEMPARAN: 'Lemparan',
  CHALLENGE: 'Challenge',
}
const stageTypeColor: Record<string, string> = {
  WAJIB: 'bg-blue-100 text-blue-700',
  REBUTAN: 'bg-orange-100 text-orange-700',
  LEMPARAN: 'bg-purple-100 text-purple-700',
  CHALLENGE: 'bg-red-100 text-red-700',
}

export default async function QuizPreviewPage({ params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const quiz = await prisma.quiz.findUnique({
    where: { id: params.id },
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
  })
  if (!quiz) notFound()

  const totalQuestions = quiz.stages.reduce((s, stage) => s + stage.questions.length, 0)
  const optionLabels = ['A', 'B', 'C', 'D']

  return (
    <NavbarWrapper>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Pratinjau: {quiz.name}</h1>
          <p className="text-sm text-gray-500">
            <Link href="/admin/quizzes" className="hover:text-brand-600">
              Paket Kuis
            </Link>{' '}
            ·{' '}
            <Link
              href={`/admin/quizzes/${quiz.id}/edit`}
              className="text-brand-600 hover:underline"
            >
              ← Kembali edit
            </Link>
          </p>
        </div>
        <div className="text-right text-sm text-gray-500">
          <p>
            {quiz.stages.length} tahap · {totalQuestions} soal
          </p>
          <p className="text-xs">{quiz.shuffleQuestions ? '✓ Urutan diacak' : '– Urutan tetap'}</p>
        </div>
      </div>

      {quiz.stages.length === 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
          Paket ini belum memiliki tahap.{' '}
          <Link href={`/admin/quizzes/${quiz.id}/edit`} className="text-brand-600 hover:underline">
            Buat tahap →
          </Link>
        </div>
      )}

      <div className="space-y-8">
        {quiz.stages.map((stage, stageIdx) => (
          <div key={stage.id}>
            {/* Header tahap */}
            <div className="flex items-center gap-3 mb-3">
              <span className="w-8 h-8 bg-gray-800 text-white text-sm font-bold rounded-full flex items-center justify-center">
                {stageIdx + 1}
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-bold text-gray-900">{stage.name}</h2>
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full font-medium ${stageTypeColor[stage.type]}`}
                  >
                    {stageTypeLabel[stage.type]}
                  </span>
                </div>
                <p className="text-xs text-gray-500">
                  {stage.questions.length} soal · {stage.timePerQuestion}dtk/soal · +
                  {stage.pointsCorrect} benar
                  {stage.pointsWrong !== 0 && ` · ${stage.pointsWrong} salah`}
                  {stage.type === 'LEMPARAN' && ` · +${stage.pointsPass} lemparan`}
                </p>
              </div>
            </div>

            {stage.questions.length === 0 && (
              <p className="text-sm text-gray-400 italic ml-11">Tahap ini belum memiliki soal.</p>
            )}

            <div className="space-y-3 ml-0">
              {stage.questions.map((sq, idx) => {
                const q = sq.question
                const options = (q.options as string[] | null) ?? ['Benar', 'Salah']
                const correctIdx = Number(q.correctAnswer)

                return (
                  <div key={sq.id} className="bg-white border border-gray-200 rounded-xl p-4">
                    {/* Header soal */}
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 bg-brand-600 text-white text-xs font-bold rounded-full flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <span
                          className="text-xs px-2 py-0.5 rounded-full font-medium"
                          style={{ background: `${q.category.color}20`, color: q.category.color }}
                        >
                          {q.category.icon} {q.category.name}
                        </span>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-medium ${diffColor[q.difficulty]}`}
                        >
                          {diffLabel[q.difficulty]}
                        </span>
                      </div>
                      <span className="text-xs text-gray-400">
                        {q.type === 'MULTIPLE_CHOICE'
                          ? 'Pilihan Ganda'
                          : q.type === 'TRUE_FALSE'
                            ? 'Benar/Salah'
                            : 'Isian'}
                      </span>
                    </div>

                    <p className="text-gray-900 font-medium mb-3 leading-relaxed text-sm">
                      {q.content}
                    </p>

                    {q.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={q.imageUrl}
                        alt="Gambar soal"
                        className="max-h-40 rounded-lg object-contain bg-gray-50 border border-gray-100 mb-3"
                      />
                    )}

                    {/* Pilihan jawaban */}
                    {q.type === 'SHORT_ANSWER' ? (
                      <div className="px-3 py-2 bg-green-50 border border-green-200 rounded-lg">
                        <p className="text-xs font-medium text-green-700">
                          Jawaban: <span className="font-bold">{q.correctAnswer}</span>
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {options.map((opt, i) => (
                          <div
                            key={i}
                            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border ${i === correctIdx ? 'bg-green-50 border-green-300' : 'border-gray-200'}`}
                          >
                            <span
                              className={`w-5 h-5 rounded-full text-xs font-bold flex items-center justify-center flex-shrink-0 ${i === correctIdx ? 'bg-green-500 text-white' : 'bg-gray-100 text-gray-500'}`}
                            >
                              {optionLabels[i] ?? String(i)}
                            </span>
                            <span
                              className={`text-sm ${i === correctIdx ? 'text-green-800 font-medium' : 'text-gray-700'}`}
                            >
                              {opt}
                            </span>
                            {i === correctIdx && (
                              <span className="ml-auto text-xs text-green-600 font-medium">
                                ✓ Benar
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {q.explanation && (
                      <div className="mt-2 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
                        <p className="text-xs font-medium text-blue-700 mb-0.5">Penjelasan:</p>
                        <p className="text-xs text-blue-800">{q.explanation}</p>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </NavbarWrapper>
  )
}
