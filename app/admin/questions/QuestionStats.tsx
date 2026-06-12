'use client'

import { useEffect, useState } from 'react'
import type { QuestionStatsData } from '@/pages/api/admin/questions/[id]/stats'

type Props = { questionId: string }

export default function QuestionStats({ questionId }: Props) {
  const [data, setData] = useState<QuestionStatsData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch(`/api/admin/questions/${questionId}/stats`)
      .then((r) => r.json())
      .then((j) => setData(j.data))
      .finally(() => setLoading(false))
  }, [questionId])

  if (loading) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl p-5">
        <p className="text-sm text-gray-400 animate-pulse">Memuat statistik…</p>
      </div>
    )
  }

  if (!data) return null

  const hasData = data.timesAnswered > 0
  const accuracyColor =
    data.accuracyRate === -1
      ? 'text-gray-400'
      : data.accuracyRate >= 70
        ? 'text-green-600'
        : data.accuracyRate >= 40
          ? 'text-yellow-600'
          : 'text-red-600'

  const accuracyLabel =
    data.accuracyRate === -1
      ? '—'
      : data.accuracyRate >= 70
        ? 'Mudah dijawab'
        : data.accuracyRate >= 40
          ? 'Cukup menantang'
          : 'Sulit dijawab'

  const maxMonthly = Math.max(...data.monthlyTrend.map((m) => m.answered), 1)

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-5">
      <h3 className="text-sm font-semibold text-gray-800">Statistik Performa Soal</h3>

      {/* Kartu ringkasan */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-gray-50 rounded-lg p-3">
          <p className="text-xs text-gray-500 mb-0.5">Total Dijawab</p>
          <p className="text-2xl font-bold text-gray-900">
            {data.timesAnswered.toLocaleString('id')}
          </p>
        </div>
        <div className="bg-gray-50 rounded-lg p-3">
          <p className="text-xs text-gray-500 mb-0.5">Dijawab Benar</p>
          <p className="text-2xl font-bold text-gray-900">
            {data.timesCorrect.toLocaleString('id')}
          </p>
        </div>
        <div className="bg-gray-50 rounded-lg p-3">
          <p className="text-xs text-gray-500 mb-0.5">Tingkat Benar</p>
          <p className={`text-2xl font-bold ${accuracyColor}`}>
            {data.accuracyRate === -1 ? '—' : `${data.accuracyRate}%`}
          </p>
          {hasData && <p className="text-xs text-gray-400 mt-0.5">{accuracyLabel}</p>}
        </div>
        <div className="bg-gray-50 rounded-lg p-3">
          <p className="text-xs text-gray-500 mb-0.5">Rata-rata Waktu</p>
          <p className="text-2xl font-bold text-gray-900">
            {data.avgTimeSpent !== null ? `${data.avgTimeSpent} dtk` : '—'}
          </p>
          {data.avgTimeSpent !== null && (
            <p className="text-xs text-gray-400 mt-0.5">detik per jawaban</p>
          )}
        </div>
      </div>

      {/* Progress bar tingkat benar */}
      {hasData && (
        <div>
          <div className="flex justify-between text-xs text-gray-500 mb-1">
            <span>Benar ({data.timesCorrect})</span>
            <span>Salah ({data.timesAnswered - data.timesCorrect})</span>
          </div>
          <div className="h-2 bg-red-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-green-500 rounded-full transition-all"
              style={{ width: `${data.accuracyRate}%` }}
            />
          </div>
        </div>
      )}

      {/* Kompetisi */}
      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-500">Dipakai di kompetisi</span>
        <span className="font-semibold text-gray-800">
          {data.distinctCompetitions > 0
            ? `${data.distinctCompetitions} kompetisi`
            : 'Belum pernah'}
        </span>
      </div>

      {/* Grafik tren 6 bulan */}
      <div>
        <p className="text-xs font-medium text-gray-600 mb-3">Tren Jawaban (6 Bulan Terakhir)</p>
        <div className="flex items-end gap-1.5 h-20">
          {data.monthlyTrend.map((m) => {
            const heightPct = maxMonthly > 0 ? Math.max((m.answered / maxMonthly) * 100, 4) : 4
            const correctPct = m.answered > 0 ? (m.correct / m.answered) * 100 : 0
            const [, mm] = m.month.split('-')
            const monthName = new Date(m.month + '-01').toLocaleString('id-ID', { month: 'short' })
            return (
              <div key={m.month} className="flex-1 flex flex-col items-center gap-1">
                <div
                  className="w-full flex flex-col justify-end rounded-sm overflow-hidden bg-gray-100"
                  style={{ height: '64px' }}
                >
                  <div
                    className="w-full rounded-sm overflow-hidden bg-red-200"
                    style={{ height: `${heightPct}%` }}
                    title={`${m.month}: ${m.answered} dijawab, ${m.correct} benar`}
                  >
                    <div className="w-full bg-green-400" style={{ height: `${correctPct}%` }} />
                  </div>
                </div>
                <span className="text-gray-400 leading-none" style={{ fontSize: '10px' }}>
                  {monthName}
                </span>
              </div>
            )
          })}
        </div>
        <div className="flex gap-3 mt-2">
          <span className="flex items-center gap-1 text-xs text-gray-500">
            <span className="w-2.5 h-2.5 rounded-sm bg-green-400 inline-block" /> Benar
          </span>
          <span className="flex items-center gap-1 text-xs text-gray-500">
            <span className="w-2.5 h-2.5 rounded-sm bg-red-200 inline-block" /> Salah
          </span>
        </div>
      </div>

      {!hasData && (
        <p className="text-center text-xs text-gray-400 pt-2">
          Soal ini belum pernah dijawab dalam sesi kuis.
        </p>
      )}
    </div>
  )
}
