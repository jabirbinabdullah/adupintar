'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import Avatar from '@/components/Avatar'

type User = {
  id: string
  name: string
  email: string
  role: 'USER' | 'ADMIN'
  banned: boolean
  createdAt: string
  avatarUrl: string | null
  _count: { registrations: number }
}

function buildUsersKey(params: { q: string; role: string; banned: string }) {
  const qs = new URLSearchParams()
  if (params.q) qs.set('q', params.q)
  if (params.role !== 'ALL') qs.set('role', params.role)
  if (params.banned !== 'ALL') qs.set('banned', params.banned === 'BANNED' ? 'true' : 'false')
  return `/api/admin/users?${qs}`
}

export default function UserTable({
  initialUsers,
  currentUserId,
}: {
  initialUsers: User[]
  currentUserId: string
}) {
  const [q, setQ] = useState('')
  const [roleFilter, setRoleFilter] = useState('ALL')
  const [bannedFilter, setBannedFilter] = useState('ALL')
  const [tempPassword, setTempPassword] = useState<{ name: string; password: string } | null>(null)

  const key = buildUsersKey({ q, role: roleFilter, banned: bannedFilter })

  // SWR key = querystring filter — kombinasi filter yang sama dedup otomatis,
  // dan fallbackData + revalidateOnMount:false hindari fetch ulang untuk view default
  // (yang sudah di-render server lewat initialUsers).
  const { data, isLoading, mutate } = useSWR<{ data?: User[] }>(key, fetcher, {
    fallbackData: { data: initialUsers },
    revalidateOnMount: false,
  })
  const users = data?.data ?? []
  const loading = isLoading

  const handleSearch = (val: string) => setQ(val)
  const handleRole = (val: string) => setRoleFilter(val)
  const handleBanned = (val: string) => setBannedFilter(val)

  const toggleBan = async (user: User) => {
    const method = user.banned ? 'DELETE' : 'POST'
    const res = await fetch(`/api/admin/users/${user.id}/ban`, { method })
    if (res.ok) {
      mutate(
        (prev) =>
          prev?.data
            ? { data: prev.data.map((u) => (u.id === user.id ? { ...u, banned: !u.banned } : u)) }
            : prev,
        { revalidate: false }
      )
    }
  }

  const resetPassword = async (user: User) => {
    if (!confirm(`Reset password ${user.name}? Password lama akan tidak berlaku.`)) return
    const res = await fetch(`/api/admin/users/${user.id}/reset-password`, { method: 'POST' })
    if (res.ok) {
      const { tempPassword: pwd } = await res.json()
      setTempPassword({ name: user.name, password: pwd })
    }
  }

  const selectStyle =
    'text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-brand-500'

  return (
    <div>
      {/* Filter bar */}
      <div className="flex flex-wrap gap-3 mb-5">
        <input
          type="text"
          placeholder="Cari nama atau email..."
          value={q}
          onChange={(e) => handleSearch(e.target.value)}
          className="flex-1 min-w-[200px] text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-500"
        />
        <select
          value={roleFilter}
          onChange={(e) => handleRole(e.target.value)}
          className={selectStyle}
        >
          <option value="ALL">Semua Role</option>
          <option value="USER">User</option>
          <option value="ADMIN">Admin</option>
        </select>
        <select
          value={bannedFilter}
          onChange={(e) => handleBanned(e.target.value)}
          className={selectStyle}
        >
          <option value="ALL">Semua Status</option>
          <option value="ACTIVE">Aktif</option>
          <option value="BANNED">Dibanned</option>
        </select>
      </div>

      {loading && <p className="text-sm text-gray-400 mb-3">Memuat...</p>}

      {/* Tabel */}
      <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500 uppercase text-xs">
            <tr>
              {['User', 'Email', 'Role', 'Kompetisi', 'Status', 'Aksi'].map((h) => (
                <th key={h} className="px-4 py-3 text-left font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {users.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-gray-400 text-sm">
                  Tidak ada user yang ditemukan.
                </td>
              </tr>
            )}
            {users.map((u) => (
              <tr key={u.id} className={`hover:bg-gray-50 ${u.banned ? 'opacity-60' : ''}`}>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Avatar name={u.name} url={u.avatarUrl} size={28} />
                    <span className="font-medium text-gray-900">{u.name}</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-gray-500">{u.email}</td>
                <td className="px-4 py-3">
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                      u.role === 'ADMIN'
                        ? 'bg-purple-100 text-purple-700'
                        : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {u.role}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-600">{u._count.registrations}</td>
                <td className="px-4 py-3">
                  {u.banned ? (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-600">
                      Dibanned
                    </span>
                  ) : (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-green-100 text-green-600">
                      Aktif
                    </span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {u.id !== currentUserId && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => toggleBan(u)}
                        className={`text-xs font-medium px-2.5 py-1 rounded-lg border transition-colors ${
                          u.banned
                            ? 'border-green-200 text-green-600 hover:bg-green-50'
                            : 'border-red-200 text-red-500 hover:bg-red-50'
                        }`}
                      >
                        {u.banned ? 'Unban' : 'Ban'}
                      </button>
                      <button
                        onClick={() => resetPassword(u)}
                        className="text-xs font-medium px-2.5 py-1 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 transition-colors"
                      >
                        Reset PW
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Modal password sementara */}
      {tempPassword && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 space-y-4">
            <h3 className="font-bold text-gray-900">Password Sementara</h3>
            <p className="text-sm text-gray-600">
              Password <strong>{tempPassword.name}</strong> telah direset. Sampaikan password
              sementara ini kepada user:
            </p>
            <div className="bg-gray-50 rounded-xl px-4 py-3 text-center">
              <code className="text-lg font-bold tracking-widest text-brand-700">
                {tempPassword.password}
              </code>
            </div>
            <p className="text-xs text-gray-400">
              User harus segera mengganti password ini setelah login.
            </p>
            <button
              onClick={() => setTempPassword(null)}
              className="w-full py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-xl transition-colors text-sm"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
