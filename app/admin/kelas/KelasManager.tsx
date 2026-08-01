'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

type SchoolOption = { id: string; name: string }

type Kelas = {
  id: string
  name: string
  nickname: string | null
  gradeLevel: number
  school: { id: string; name: string }
  _count: { students: number }
}

type StudentUser = {
  id: string
  name: string
  email: string
  avatarUrl: string | null
}

type Props = { initialKelasList: Kelas[]; schools: SchoolOption[] }

const inputClass =
  'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500'

export default function KelasManager({ initialKelasList, schools }: Props) {
  const router = useRouter()
  const [kelasList, setKelasList] = useState(initialKelasList)
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)

  const [name, setName] = useState('')
  const [nickname, setNickname] = useState('')
  const [gradeLevel, setGradeLevel] = useState('10')
  const [schoolId, setSchoolId] = useState(schools[0]?.id ?? '')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  // Panel kelola siswa
  const [manageId, setManageId] = useState<string | null>(null)
  const [students, setStudents] = useState<StudentUser[]>([])
  const [studentsLoading, setStudentsLoading] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<StudentUser[]>([])
  const [searchLoading, setSearchLoading] = useState(false)

  const resetForm = () => {
    setName('')
    setNickname('')
    setGradeLevel('10')
    setSchoolId(schools[0]?.id ?? '')
    setEditId(null)
    setError('')
    setShowForm(false)
  }

  const openEdit = (k: Kelas) => {
    setEditId(k.id)
    setName(k.name)
    setNickname(k.nickname ?? '')
    setGradeLevel(String(k.gradeLevel))
    setSchoolId(k.school.id)
    setShowForm(true)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    const url = editId ? `/api/admin/kelas/${editId}` : '/api/admin/kelas'
    const method = editId ? 'PATCH' : 'POST'
    const body = editId
      ? { name, nickname: nickname || null, gradeLevel: Number(gradeLevel) }
      : { name, nickname: nickname || undefined, gradeLevel: Number(gradeLevel), schoolId }

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json()
    setLoading(false)

    if (!res.ok) {
      setError(data.error)
      return
    }

    resetForm()
    router.refresh()
    if (editId) {
      setKelasList((prev) => prev.map((k) => (k.id === editId ? { ...k, ...data.data } : k)))
    } else {
      const school = schools.find((s) => s.id === schoolId)
      setKelasList((prev) => [
        ...prev,
        { ...data.data, school: school ?? { id: schoolId, name: '' }, _count: { students: 0 } },
      ])
    }
  }

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Hapus kelas "${name}"?`)) return
    const res = await fetch(`/api/admin/kelas/${id}`, { method: 'DELETE' })
    const data = await res.json()
    if (!res.ok) {
      alert(data.error)
      return
    }
    setKelasList((prev) => prev.filter((k) => k.id !== id))
  }

  const openManageStudents = async (id: string) => {
    setManageId(id)
    setStudents([])
    setSearchQuery('')
    setSearchResults([])
    setStudentsLoading(true)
    const res = await fetch(`/api/admin/kelas/${id}/students`)
    const data = await res.json()
    setStudentsLoading(false)
    if (res.ok) setStudents(data.data)
  }

  const closeManageStudents = () => {
    setManageId(null)
    setStudents([])
    setSearchResults([])
    setSearchQuery('')
  }

  const updateCount = (id: string, count: number) => {
    setKelasList((prev) =>
      prev.map((k) => (k.id === id ? { ...k, _count: { students: count } } : k))
    )
  }

  const handleSearch = async () => {
    if (!searchQuery.trim()) {
      setSearchResults([])
      return
    }
    setSearchLoading(true)
    const res = await fetch(`/api/admin/users?q=${encodeURIComponent(searchQuery.trim())}`)
    const data = await res.json()
    setSearchLoading(false)
    if (res.ok) setSearchResults(data.data)
  }

  const assignStudent = async (userId: string) => {
    if (!manageId) return
    const res = await fetch(`/api/admin/kelas/${manageId}/students`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userIds: [userId], action: 'assign' }),
    })
    const data = await res.json()
    if (!res.ok) {
      alert(data.error)
      return
    }
    setStudents(data.data)
    setSearchResults((prev) => prev.filter((u) => u.id !== userId))
    updateCount(manageId, data.data.length)
  }

  const unassignStudent = async (userId: string) => {
    if (!manageId) return
    const res = await fetch(`/api/admin/kelas/${manageId}/students`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userIds: [userId], action: 'unassign' }),
    })
    const data = await res.json()
    if (!res.ok) {
      alert(data.error)
      return
    }
    setStudents(data.data)
    updateCount(manageId, data.data.length)
  }

  const managedKelas = kelasList.find((k) => k.id === manageId)

  return (
    <div>
      {!showForm && (
        <button
          onClick={() => setShowForm(true)}
          className="mb-6 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-lg transition-colors"
        >
          + Tambah Kelas
        </button>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-gray-200 rounded-xl p-5 mb-6 space-y-4"
        >
          <h2 className="font-semibold text-gray-800">{editId ? 'Edit Kelas' : 'Kelas Baru'}</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Nama Resmi</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className={inputClass}
                placeholder="12-IPS-1"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Julukan <span className="text-gray-400">(opsional)</span>
              </label>
              <input
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                className={inputClass}
                placeholder="Social Squad 26"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Tingkat</label>
              <input
                type="number"
                min={1}
                max={12}
                value={gradeLevel}
                onChange={(e) => setGradeLevel(e.target.value)}
                required
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Sekolah</label>
              <select
                value={schoolId}
                onChange={(e) => setSchoolId(e.target.value)}
                required
                disabled={!!editId}
                className={`${inputClass} ${editId ? 'bg-gray-50' : ''}`}
              >
                {schools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
          <div className="flex gap-3">
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-600 hover:bg-gray-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              {loading ? 'Menyimpan...' : editId ? 'Simpan' : 'Buat Kelas'}
            </button>
          </div>
        </form>
      )}

      {kelasList.length === 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
          Belum ada kelas. Buat kelas pertama Anda.
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
        {kelasList.map((k) => (
          <div key={k.id} className="bg-white border border-gray-200 rounded-xl p-4 group">
            <div className="flex items-start justify-between">
              <div className="min-w-0">
                <p className="font-semibold text-gray-900 text-sm truncate">{k.name}</p>
                {k.nickname && (
                  <span className="inline-block mt-1 text-xs font-medium text-brand-700 bg-brand-50 border border-brand-100 rounded-full px-2 py-0.5">
                    {k.nickname}
                  </span>
                )}
                <p className="text-xs text-gray-400 mt-1">
                  {k.school.name} · Tingkat {k.gradeLevel}
                </p>
                <p className="text-xs text-gray-400 mt-0.5">{k._count.students} siswa</p>
              </div>
              <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                <button
                  onClick={() => openEdit(k)}
                  className="text-xs text-gray-500 hover:text-gray-800 px-2 py-1 rounded hover:bg-gray-100"
                >
                  Edit
                </button>
                <button
                  onClick={() => handleDelete(k.id, k.name)}
                  className="text-xs text-red-500 hover:text-red-700 px-2 py-1 rounded hover:bg-red-50"
                >
                  Hapus
                </button>
              </div>
            </div>
            <button
              onClick={() => openManageStudents(k.id)}
              className="mt-3 w-full text-xs font-medium text-brand-600 border border-brand-200 rounded-lg py-1.5 hover:bg-brand-50 transition-colors"
            >
              Kelola Siswa
            </button>
          </div>
        ))}
      </div>

      {/* Panel kelola siswa */}
      {manageId && managedKelas && (
        <div
          className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
          onClick={closeManageStudents}
        >
          <div
            className="bg-white rounded-xl max-w-lg w-full max-h-[80vh] overflow-y-auto p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-gray-800">
                Siswa — {managedKelas.name}
                {managedKelas.nickname ? ` (${managedKelas.nickname})` : ''}
              </h2>
              <button
                onClick={closeManageStudents}
                className="text-gray-400 hover:text-gray-600 text-sm"
              >
                Tutup
              </button>
            </div>

            <div className="mb-4">
              <p className="text-xs font-medium text-gray-500 mb-2">Anggota ({students.length})</p>
              {studentsLoading && <p className="text-sm text-gray-400">Memuat...</p>}
              {!studentsLoading && students.length === 0 && (
                <p className="text-sm text-gray-400">Belum ada siswa di kelas ini.</p>
              )}
              <div className="space-y-1">
                {students.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between px-3 py-2 border border-gray-100 rounded-lg"
                  >
                    <div className="min-w-0">
                      <p className="text-sm text-gray-800 truncate">{u.name}</p>
                      <p className="text-xs text-gray-400 truncate">{u.email}</p>
                    </div>
                    <button
                      onClick={() => unassignStudent(u.id)}
                      className="text-xs text-red-500 hover:text-red-700 flex-shrink-0 ml-2"
                    >
                      Keluarkan
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-gray-500 mb-2">Tambah siswa</p>
              <div className="flex gap-2 mb-2">
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                  className={inputClass}
                  placeholder="Cari nama atau email siswa..."
                />
                <button
                  onClick={handleSearch}
                  className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-600 hover:bg-gray-50 flex-shrink-0"
                >
                  {searchLoading ? '...' : 'Cari'}
                </button>
              </div>
              <div className="space-y-1">
                {searchResults
                  .filter((u) => !students.some((s) => s.id === u.id))
                  .map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between px-3 py-2 border border-gray-100 rounded-lg"
                    >
                      <div className="min-w-0">
                        <p className="text-sm text-gray-800 truncate">{u.name}</p>
                        <p className="text-xs text-gray-400 truncate">{u.email}</p>
                      </div>
                      <button
                        onClick={() => assignStudent(u.id)}
                        className="text-xs text-brand-600 hover:text-brand-700 flex-shrink-0 ml-2"
                      >
                        Tambahkan
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
