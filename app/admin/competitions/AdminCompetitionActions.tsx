'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'

type Props = {
  competitionId: string
  status: string
}

export default function AdminCompetitionActions({ competitionId, status }: Props) {
  const router = useRouter()

  const handleStart = async () => {
    const res = await fetch(`/api/competitions/${competitionId}/start`, { method: 'POST' })
    if (res.ok) {
      router.refresh()
    } else {
      const data = await res.json()
      alert(`Error: ${data.error}`)
    }
  }

  return (
    <div className="flex items-center gap-3">
      {status === 'PENDING' && (
        <button
          onClick={handleStart}
          className="text-xs font-semibold text-white bg-green-600 hover:bg-green-700 px-3 py-1.5 rounded-lg transition-colors"
        >
          Mulai
        </button>
      )}
      {status !== 'FINISHED' && (
        <Link
          href={`/admin/competitions/${competitionId}/edit`}
          className="text-xs font-semibold text-gray-600 hover:text-gray-900 bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg transition-colors"
        >
          Edit
        </Link>
      )}
      <Link
        href={`/competitions/${competitionId}`}
        className="text-xs text-brand-600 hover:underline font-medium"
      >
        Lihat
      </Link>
    </div>
  )
}
