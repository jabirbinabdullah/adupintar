'use client'

import { useState } from 'react'

type AnswerRow = {
  attemptId: string
  studentName: string
  kelasName: string
  answer: string
  pointsAwarded: number | null
}

type Props = {
  assessmentId: string
  questionId: string
  maxPoints: number
  answers: AnswerRow[]
}

export default function ShortAnswerGrading({
  assessmentId,
  questionId,
  maxPoints,
  answers,
}: Props) {
  const [points, setPoints] = useState<Record<string, string>>(() =>
    Object.fromEntries(answers.map((a) => [a.attemptId, a.pointsAwarded?.toString() ?? '']))
  )
  const [graded, setGraded] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(answers.map((a) => [a.attemptId, a.pointsAwarded !== null]))
  )
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const setPoint = (attemptId: string, value: string) => {
    setPoints((prev) => ({ ...prev, [attemptId]: value }))
  }

  const saveAll = async () => {
    setError('')
    setMessage('')

    const grades = answers
      .map((a) => {
        const raw = points[a.attemptId]
        if (raw === undefined || raw === '') return null
        const pointsAwarded = Number(raw)
        if (!Number.isInteger(pointsAwarded)) return null
        return { attemptId: a.attemptId, pointsAwarded }
      })
      .filter((g): g is { attemptId: string; pointsAwarded: number } => g !== null)

    if (grades.length === 0) {
      setError('Isi poin minimal 1 jawaban sebelum menyimpan')
      return
    }

    setSaving(true)
    const res = await fetch(
      `/api/admin/assessments/${assessmentId}/questions/${questionId}/grade`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ grades }),
      }
    )
    const data = await res.json()
    setSaving(false)
    if (!res.ok) {
      setError(data.error)
      return
    }
    setGraded((prev) => {
      const next = { ...prev }
      for (const g of grades) next[g.attemptId] = true
      return next
    })
    setMessage(`${grades.length} jawaban tersimpan — siswa akan dinotifikasi skor terbaru.`)
    setTimeout(() => setMessage(''), 4000)
  }

  if (answers.length === 0) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
        Belum ada siswa yang menjawab soal ini.
      </div>
    )
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <div className="flex items-center justify-between p-3 border-b border-gray-100">
        <p className="text-xs text-gray-500">
          {answers.length} jawaban · poin maksimal {maxPoints}
        </p>
        <div className="flex items-center gap-2">
          {error && <span className="text-xs text-red-600">{error}</span>}
          {message && <span className="text-xs text-green-600">{message}</span>}
          <button
            onClick={saveAll}
            disabled={saving}
            className="text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 px-3 py-1.5 rounded-lg"
          >
            {saving ? 'Menyimpan…' : 'Simpan Semua'}
          </button>
        </div>
      </div>
      <div className="divide-y divide-gray-50">
        {answers.map((a) => (
          <div key={a.attemptId} className="flex items-start gap-3 px-3 py-2.5">
            <div className="w-40 flex-shrink-0">
              <p className="text-xs font-medium text-gray-800">{a.studentName}</p>
              <p className="text-xs text-gray-400">{a.kelasName}</p>
            </div>
            <p className="flex-1 text-sm text-gray-700 whitespace-pre-wrap">{a.answer}</p>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <input
                type="number"
                min={0}
                max={maxPoints}
                value={points[a.attemptId] ?? ''}
                onChange={(e) => setPoint(a.attemptId, e.target.value)}
                className="w-16 px-2 py-1 border border-gray-300 rounded-lg text-xs text-right"
                placeholder="0"
              />
              <span className="text-xs text-gray-400">/ {maxPoints}</span>
              {graded[a.attemptId] && (
                <span className="text-xs text-green-600 flex-shrink-0">✓</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
