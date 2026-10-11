'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

type Props = {
  quizId: string
  initialPublic: boolean
  initialEditorsPick: boolean
  initialFlagged: boolean
}

// Kontrol moderasi discovery kuis publik (Fase 8.3) — admin menandai kuis
// publik/privat, "Pilihan Editor" (kurasi manual, terpisah dari sort
// algoritmik di app/quiz/discover), dan menyembunyikan kuis bermasalah tanpa
// menghapusnya (pola soft-flag, sama seperti ChatMessage.deleted).
export default function QuizDiscoveryToggles({
  quizId,
  initialPublic,
  initialEditorsPick,
  initialFlagged,
}: Props) {
  const router = useRouter()
  const [isPublic, setIsPublic] = useState(initialPublic)
  const [editorsPick, setEditorsPick] = useState(initialEditorsPick)
  const [isFlagged, setIsFlagged] = useState(initialFlagged)
  const [saving, setSaving] = useState(false)

  async function patch(data: Record<string, boolean>, apply: () => void) {
    setSaving(true)
    apply()
    try {
      const res = await fetch(`/api/admin/quizzes/${quizId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      if (res.ok) router.refresh()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <button
        onClick={() => patch({ isPublic: !isPublic }, () => setIsPublic(!isPublic))}
        disabled={saving}
        className={`text-xs font-medium px-2 py-1 rounded-lg transition-colors disabled:opacity-50 ${
          isPublic ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'
        }`}
      >
        {isPublic ? 'Publik' : 'Privat'}
      </button>
      {isPublic && (
        <button
          onClick={() => patch({ editorsPick: !editorsPick }, () => setEditorsPick(!editorsPick))}
          disabled={saving}
          className={`text-xs font-medium px-2 py-1 rounded-lg transition-colors disabled:opacity-50 ${
            editorsPick ? 'bg-amber-50 text-amber-700' : 'bg-gray-100 text-gray-500'
          }`}
        >
          {editorsPick ? 'Pilihan Editor' : 'Jadikan Pilihan Editor'}
        </button>
      )}
      {isPublic && (
        <button
          onClick={() => patch({ isFlagged: !isFlagged }, () => setIsFlagged(!isFlagged))}
          disabled={saving}
          className={`text-xs font-medium px-2 py-1 rounded-lg transition-colors disabled:opacity-50 ${
            isFlagged ? 'bg-red-50 text-red-700' : 'bg-gray-100 text-gray-400'
          }`}
        >
          {isFlagged ? 'Disembunyikan' : 'Sembunyikan'}
        </button>
      )}
    </div>
  )
}
