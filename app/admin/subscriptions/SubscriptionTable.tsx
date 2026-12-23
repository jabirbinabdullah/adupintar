'use client'

import { Fragment, useState } from 'react'
import useSWR from 'swr'
import StatusBadge from '@/components/StatusBadge'
import { fetcher } from '@/lib/fetcher'
import { jakartaDateString } from '@/lib/dateJakarta'
import type { TeamSubscriptionRow } from '@/lib/adminSubscriptions'

const statusLabel = { ACTIVE: 'Aktif', EXPIRED: 'Berakhir', CANCELED: 'Dibatalkan' }
const fieldClass =
  'block mt-1 px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-500'

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  })

export default function SubscriptionTable({
  initialTeams,
}: {
  initialTeams: TeamSubscriptionRow[]
}) {
  const [q, setQ] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const { data, mutate } = useSWR<{ data?: TeamSubscriptionRow[] }>(
    `/api/admin/subscriptions?${new URLSearchParams({ q })}`,
    fetcher,
    {
      fallbackData: q === '' ? { data: initialTeams } : undefined,
      keepPreviousData: true,
      revalidateOnMount: false,
    }
  )
  const teams = data?.data ?? []

  return (
    <>
      <label htmlFor="team-search" className="sr-only">
        Cari tim
      </label>
      <input
        id="team-search"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Cari nama tim, ketua, atau email"
        className="w-full max-w-sm mb-4 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
      />
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 text-xs border-b border-gray-200">
              <tr>
                {['Tim', 'Ketua', 'Paket', 'Status', 'Berlaku sampai', 'Kompetisi bulan ini'].map(
                  (h) => (
                    <th key={h} className="px-4 py-3 text-left font-semibold">
                      {h}
                    </th>
                  )
                )}
                <th className="px-4 py-3">
                  <span className="sr-only">Tindakan</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {teams.map((team) => (
                <Fragment key={team.id}>
                  <tr className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium text-gray-900">{team.name}</td>
                    <td className="px-4 py-3">
                      <p className="text-gray-800">{team.leader.name}</p>
                      <p className="text-xs text-gray-500">{team.leader.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        status={team.plan}
                        label={team.plan === 'ORGANIZER' ? 'Organizer' : 'Gratis'}
                      />
                    </td>
                    <td className="px-4 py-3">
                      {team.plan === 'ORGANIZER' ? (
                        <StatusBadge
                          status={team.effectiveStatus}
                          label={statusLabel[team.effectiveStatus]}
                        />
                      ) : (
                        <span className="text-gray-500">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-700 whitespace-nowrap">
                      {team.periodEnd ? formatDate(team.periodEnd) : '-'}
                    </td>
                    <td className="px-4 py-3 text-gray-700 tabular-nums">
                      {team.competitionsThisMonth}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => setEditingId(editingId === team.id ? null : team.id)}
                        aria-expanded={editingId === team.id}
                        className="text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg transition-colors"
                      >
                        {editingId === team.id ? 'Tutup' : 'Atur'}
                      </button>
                    </td>
                  </tr>
                  {editingId === team.id && (
                    <tr>
                      <td colSpan={7} className="px-4 py-4 bg-gray-50">
                        <SubscriptionEditor
                          team={team}
                          onSaved={() => {
                            setEditingId(null)
                            mutate()
                          }}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {teams.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-gray-500">
                    Tidak ada tim yang cocok.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {teams.length === 100 && (
        <p className="text-xs text-gray-500 mt-2">
          Menampilkan 100 tim pertama. Gunakan pencarian untuk menemukan tim lain.
        </p>
      )}
    </>
  )
}

function SubscriptionEditor({ team, onSaved }: { team: TeamSubscriptionRow; onSaved: () => void }) {
  const [plan, setPlan] = useState(team.plan)
  const [status, setStatus] = useState(team.status)
  const [periodEnd, setPeriodEnd] = useState(
    team.periodEnd ? jakartaDateString(new Date(team.periodEnd)) : ''
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    const res = await fetch(`/api/admin/subscriptions/${team.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan, status, periodEnd: periodEnd || null }),
    })
    setSaving(false)
    if (res.ok) {
      onSaved()
    } else {
      const data = await res.json()
      setError(data.error || 'Gagal menyimpan langganan')
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-4">
      <label className="text-xs font-medium text-gray-700">
        Paket
        <select
          value={plan}
          onChange={(e) => setPlan(e.target.value as typeof plan)}
          className={fieldClass}
        >
          <option value="FREE">Gratis</option>
          <option value="ORGANIZER">Organizer</option>
        </select>
      </label>
      {plan === 'ORGANIZER' && (
        <>
          <label className="text-xs font-medium text-gray-700">
            Status
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as typeof status)}
              className={fieldClass}
            >
              <option value="ACTIVE">Aktif</option>
              <option value="EXPIRED">Berakhir</option>
              <option value="CANCELED">Dibatalkan</option>
            </select>
          </label>
          <label className="text-xs font-medium text-gray-700">
            Berlaku sampai (termasuk hari itu)
            <input
              type="date"
              required
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              className={fieldClass}
            />
          </label>
        </>
      )}
      <button
        type="submit"
        disabled={saving}
        className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
      >
        {saving ? 'Menyimpan...' : 'Simpan'}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-600 w-full">
          {error}
        </p>
      )}
    </form>
  )
}
