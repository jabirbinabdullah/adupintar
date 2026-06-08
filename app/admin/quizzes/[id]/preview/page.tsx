import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'

const diffColor: Record<string, string> = { EASY: 'bg-green-100 text-green-700', MEDIUM: 'bg-yellow-100 text-yellow-700', HARD: 'bg-red-100 text-red-700' }
const diffLabel: Record<string, string> = { EASY: 'Mudah', MEDIUM: 'Sedang', HARD: 'Sulit' }

export default async function QuizPreviewPage({ params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const quiz = await prisma.quiz.findUnique({
    where: { id: params.id },
    include: {
      questions: {
        orderBy: { order: 'asc' },
        include: { question: { include: { category: true } } },
      },
    },
  })
  if (!quiz) notFound()

  const totalPoints = quiz.questions.reduce((s, qq) => s + (qq.pointOverride ?? qq.question.points), 0)

  const optionLabels = ['A', 'B', 'C', 'D']

  return (
    <NavbarWrapper>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Pratinjau: {quiz.name}</h1>
          <p className="text-sm text-gray-500">
            <Link href="/admin/quizzes" className="hover:text-brand-600">Paket Kuis</Link> ·{' '}
            <Link href={`/admin/quizzes/${quiz.id}/edit`} className="text-brand-600 hover:underline">← Kembali edit</Link>
          </p>
        </div>
        <div className="text-right text-sm text-gray-500">
          <p>{quiz.questions.length} soal · {totalPoints} poin total</p>
          <p className="text-xs">{quiz.shuffleQuestions ? '✓ Urutan diacak' : '– Urutan tetap'}</p>
        </div>
      </div>

      {quiz.questions.length === 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
          Paket ini belum memiliki soal.{' '}
          <Link href={`/admin/quizzes/${quiz.id}/edit`} className="text-brand-600 hover:underline">Tambah soal →</Link>
        </div>
      )}

      <div className="space-y-5">
        {quiz.questions.map((qq, idx) => {
          const q = qq.question
          const options = (q.options as string[] | null) ?? ['Benar', 'Salah']
          const correctIdx = Number(q.correctAnswer)

          return (
            <div key={qq.id} className="bg-white border border-gray-200 rounded-xl p-5">
              {/* Header */}
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 bg-brand-600 text-white text-xs font-bold rounded-full flex items-center justify-center">{idx + 1}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ background: `${q.category.color}20`, color: q.category.color }}>{q.category.icon} {q.category.name}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${diffColor[q.difficulty]}`}>{diffLabel[q.difficulty]}</span>
                  <span className="text-xs text-gray-400">{qq.pointOverride ?? q.points} poin</span>
                </div>
                <span className="text-xs text-gray-400">{q.type === 'MULTIPLE_CHOICE' ? 'Pilihan Ganda' : 'Benar/Salah'}</span>
              </div>

              {/* Teks soal */}
              <p className="text-gray-900 font-medium mb-3 leading-relaxed">{q.content}</p>

              {/* Gambar */}
              {q.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={q.imageUrl} alt="Gambar soal" className="max-h-48 rounded-lg object-contain bg-gray-50 border border-gray-100 mb-3" />
              )}

              {/* Pilihan */}
              <div className="space-y-2">
                {options.map((opt, i) => (
                  <div key={i} className={`flex items-center gap-3 px-3 py-2 rounded-lg border ${i === correctIdx ? 'bg-green-50 border-green-300' : 'border-gray-200'}`}>
                    <span className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center flex-shrink-0 ${i === correctIdx ? 'bg-green-500 text-white' : 'bg-gray-100 text-gray-500'}`}>
                      {optionLabels[i] ?? String(i)}
                    </span>
                    <span className={`text-sm ${i === correctIdx ? 'text-green-800 font-medium' : 'text-gray-700'}`}>{opt}</span>
                    {i === correctIdx && <span className="ml-auto text-xs text-green-600 font-medium">✓ Jawaban benar</span>}
                  </div>
                ))}
              </div>

              {/* Penjelasan */}
              {q.explanation && (
                <div className="mt-3 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
                  <p className="text-xs font-medium text-blue-700 mb-0.5">Penjelasan:</p>
                  <p className="text-sm text-blue-800">{q.explanation}</p>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </NavbarWrapper>
  )
}
