'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

type School = {
  id: string
  name: string
  npsn: string | null
  address: string | null
  _count: { kelasList: number }
}

type Props = { initialSchools: School[] }

const inputClass =
  'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500'

export default function SchoolManager({ initialSchools }: Props) {
  const router = useRouter()
  const [schools, setSchools] = useState(initialSchools)
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)

  const [name, setName] = useState('')
  const [npsn, setNpsn] = useState('')
  const [address, setAddress] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const resetForm = () => {
    setName('')
    setNpsn('')
    setAddress('')
    setEditId(null)
    setError('')
    setShowForm(false)
  }

  const openEdit = (s: School) => {
    setEditId(s.id)
    setName(s.name)
    setNpsn(s.npsn ?? '')
    setAddress(s.address ?? '')
    setShowForm(true)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    const url = editId ? `/api/admin/schools/${editId}` : '/api/admin/schools'
    const method = editId ? 'PATCH' : 'POST'
    const body = { name, npsn: npsn || undefined, address: address || undefined }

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
      setSchools((prev) => prev.map((s) => (s.id === editId ? { ...s, ...data.data } : s)))
    } else {
      setSchools((prev) => [...prev, { ...data.data, _count: { kelasList: 0 } }])
    }
  }

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Hapus sekolah "${name}"?`)) return
    const res = await fetch(`/api/admin/schools/${id}`, { method: 'DELETE' })
    const data = await res.json()
    if (!res.ok) {
      alert(data.error)
      return
    }
    setSchools((prev) => prev.filter((s) => s.id !== id))
  }

  return (
    <div>
      {!showForm && (
        <button
          onClick={() => setShowForm(true)}
          className="mb-6 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-lg transition-colors"
        >
          + Tambah Sekolah
        </button>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-gray-200 rounded-xl p-5 mb-6 space-y-4"
        >
          <h2 className="font-semibold text-gray-800">
            {editId ? 'Edit Sekolah' : 'Sekolah Baru'}
          </h2>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Nama Sekolah</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className={inputClass}
              placeholder="SMA Negeri 1 Contoh"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                NPSN <span className="text-gray-400">(opsional)</span>
              </label>
              <input
                value={npsn}
                onChange={(e) => setNpsn(e.target.value)}
                className={inputClass}
                placeholder="20123456"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Alamat <span className="text-gray-400">(opsional)</span>
              </label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className={inputClass}
                placeholder="Jl. Contoh No. 1"
              />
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
              {loading ? 'Menyimpan...' : editId ? 'Simpan' : 'Buat Sekolah'}
            </button>
          </div>
        </form>
      )}

      {schools.length === 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
          Belum ada sekolah. Tambahkan sekolah pertama Anda.
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
        {schools.map((s) => (
          <div key={s.id} className="bg-white border border-gray-200 rounded-xl p-4 group">
            <div className="flex items-start justify-between">
              <div className="min-w-0">
                <p className="font-semibold text-gray-900 text-sm truncate">{s.name}</p>
                {s.npsn && <p className="text-xs text-gray-400 mt-0.5">NPSN {s.npsn}</p>}
                {s.address && <p className="text-xs text-gray-400 mt-0.5 truncate">{s.address}</p>}
                <p className="text-xs text-gray-400 mt-1">{s._count.kelasList} kelas</p>
              </div>
              <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                <button
                  onClick={() => openEdit(s)}
                  className="text-xs text-gray-500 hover:text-gray-800 px-2 py-1 rounded hover:bg-gray-100"
                >
                  Edit
                </button>
                <button
                  onClick={() => handleDelete(s.id, s.name)}
                  className="text-xs text-red-500 hover:text-red-700 px-2 py-1 rounded hover:bg-red-50"
                >
                  Hapus
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
