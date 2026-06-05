'use client'

import { useRouter } from 'next/navigation'
import type { Quiz } from '../pages/api/quizzes'

type Props = {
  quiz: Quiz
  // onStart kept for backward compat with Pages Router + tests
  onStart?: (id: string) => void
}

export default function QuizCard({ quiz, onStart }: Props) {
  const router = useRouter()

  const handleStart = () => {
    if (onStart) {
      onStart(quiz.id)
    } else {
      router.push(`/quiz/${quiz.id}`)
    }
  }

  return (
    <div className="w-60 border border-gray-200 rounded-xl p-4 shadow-sm flex flex-col justify-between bg-white hover:shadow-md transition-shadow">
      <div>
        <h3 className="text-lg font-semibold text-gray-800 mb-1">{quiz.title}</h3>
        <p className="text-sm text-gray-500">{quiz.questions.length} Pertanyaan</p>
      </div>
      <button
        onClick={handleStart}
        className="mt-4 w-full py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-medium rounded-lg transition-colors"
      >
        Mulai Kuis
      </button>
    </div>
  )
}
