'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'

type Props = {
  competitionId: string
  status: string
  /** Halaman pengelolaan asal: menentukan tautan Edit dan tujuan setelah hapus. */
  area: 'admin' | 'team'
}

export default function CompetitionLifecycleActions({ competitionId, status, area }: Props) {
  const router = useRouter()
  const base = `/${area}/competitions/${competitionId}`

  const handleStart = async () => {
    const res = await fetch(`/api/competitions/${competitionId}/start`, { method: 'POST' })
    if (res.ok) {
      router.refresh()
    } else {
      const data = await res.json()
      alert(`Error: ${data.error}`)
    }
  }

  const handleFinish = async () => {
    if (!confirm('Selesaikan kompetisi ini? Semua match yang belum selesai akan diabaikan.')) return
    const res = await fetch(`/api/competitions/${competitionId}/finish`, { method: 'POST' })
    if (res.ok) {
      router.refresh()
    } else {
      const data = await res.json()
      alert(`Error: ${data.error}`)
    }
  }

  const handleDelete = async () => {
    if (!confirm('Hapus kompetisi ini? Tindakan ini tidak dapat dibatalkan.')) return
    const res = await fetch(`/api/competitions/${competitionId}/delete`, { method: 'DELETE' })
    if (res.ok) {
      if (area === 'team') router.push('/team')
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
      {status === 'IN_PROGRESS' && (
        <button
          onClick={handleFinish}
          className="text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 px-3 py-1.5 rounded-lg transition-colors"
        >
          Selesaikan
        </button>
      )}
      {status !== 'FINISHED' && (
        <Link
          href={`${base}/edit`}
          className="text-xs font-semibold text-gray-600 hover:text-gray-900 bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg transition-colors"
        >
          Edit
        </Link>
      )}
      {area === 'admin' && (
        <Link
          href={`${base}/paket-soal`}
          className="text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 px-3 py-1.5 rounded-lg transition-colors"
        >
          Paket Soal
        </Link>
      )}
      {status === 'PENDING' && (
        <button
          onClick={handleDelete}
          className="text-xs font-semibold text-red-600 hover:text-red-800 bg-red-50 hover:bg-red-100 px-3 py-1.5 rounded-lg transition-colors"
        >
          Hapus
        </button>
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
