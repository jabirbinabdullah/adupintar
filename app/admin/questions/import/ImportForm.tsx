'use client'

import { useState, useRef } from 'react'
import Link from 'next/link'
import { BarChart } from '@/components/icons'

type RowResult = { row: number; status: 'ok' | 'error'; message?: string; content?: string }
type ImportResult = {
  total: number
  inserted: number
  failed: number
  errors: RowResult[]
  message: string
}

export default function ImportForm() {
  const [file, setFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    if (!f.name.endsWith('.xlsx')) {
      setError('Hanya file .xlsx yang diterima')
      return
    }
    if (f.size > 5 * 1024 * 1024) {
      setError('Ukuran file maksimal 5 MB')
      return
    }
    setError('')
    setFile(f)
    setResult(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!file) return
    setLoading(true)
    setError('')
    setResult(null)

    // Konversi ke base64
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = (ev) => {
        const dataUrl = ev.target?.result as string
        resolve(dataUrl.split(',')[1])
      }
      reader.onerror = reject
      reader.readAsDataURL(file)
    })

    const res = await fetch('/api/admin/questions/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileBase64: base64 }),
    })

    const data = await res.json()
    setLoading(false)

    if (!res.ok) {
      setError(data.error || 'Import gagal')
      return
    }

    setResult(data.data)
    setFile(null)
    if (fileRef.current) fileRef.current.value = ''
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Panduan */}
      <div className="bg-blue-50 border border-blue-100 rounded-xl p-4">
        <p className="text-sm font-semibold text-blue-800 mb-2">Cara Import</p>
        <ol className="text-sm text-blue-700 space-y-1 list-decimal list-inside">
          <li>Download template XLSX terlebih dahulu</li>
          <li>Isi data soal sesuai kolom yang tersedia (lihat sheet Petunjuk)</li>
          <li>Simpan file, lalu upload di sini</li>
        </ol>
        <Link
          href="/api/admin/questions/template"
          className="inline-block mt-3 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors"
        >
          ⬇ Download Template XLSX
        </Link>
      </div>

      {/* Upload area */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">Pilih File XLSX</label>
        <div
          onClick={() => fileRef.current?.click()}
          className={`cursor-pointer border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
            file ? 'border-brand-400 bg-brand-50' : 'border-gray-300 hover:border-brand-400'
          }`}
        >
          {file ? (
            <div>
              <BarChart className="w-7 h-7 mx-auto mb-2 text-brand-500" />
              <p className="font-medium text-gray-900">{file.name}</p>
              <p className="text-sm text-gray-500 mt-1">{(file.size / 1024).toFixed(1)} KB</p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setFile(null)
                  if (fileRef.current) fileRef.current.value = ''
                }}
                className="mt-2 text-xs text-red-500 hover:underline"
              >
                Hapus
              </button>
            </div>
          ) : (
            <div className="text-gray-400">
              <p className="text-3xl mb-2">📥</p>
              <p className="font-medium text-gray-600">Klik untuk pilih file</p>
              <p className="text-sm mt-1">Format .xlsx · Maks 5 MB</p>
            </div>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx"
          className="hidden"
          onChange={handleFileChange}
        />
      </div>

      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <div className="flex gap-3">
        <Link
          href="/admin/questions"
          className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-600 hover:bg-gray-50"
        >
          Batal
        </Link>
        <button
          type="submit"
          disabled={!file || loading}
          className="flex-1 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-semibold rounded-lg text-sm transition-colors"
        >
          {loading ? 'Mengimpor...' : 'Import Soal'}
        </button>
      </div>

      {/* Hasil import */}
      {result && (
        <div
          className={`rounded-xl border p-4 ${result.failed === 0 ? 'bg-green-50 border-green-200' : 'bg-yellow-50 border-yellow-200'}`}
        >
          <p
            className={`font-semibold mb-2 ${result.failed === 0 ? 'text-green-800' : 'text-yellow-800'}`}
          >
            {result.message}
          </p>
          <div className="flex gap-4 text-sm mb-3">
            <span className="text-gray-600">
              Total baris: <strong>{result.total}</strong>
            </span>
            <span className="text-green-700">
              Berhasil: <strong>{result.inserted}</strong>
            </span>
            {result.failed > 0 && (
              <span className="text-red-600">
                Gagal: <strong>{result.failed}</strong>
              </span>
            )}
          </div>
          {result.errors.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-gray-600 mb-1">Detail error:</p>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {result.errors.map((e) => (
                  <div
                    key={e.row}
                    className="text-xs bg-white border border-red-100 rounded px-2 py-1"
                  >
                    <span className="font-medium text-red-600">Baris {e.row}:</span>{' '}
                    <span className="text-gray-700">{e.message}</span>
                    {e.content && (
                      <span className="text-gray-400">
                        {' '}
                        — &ldquo;{e.content.slice(0, 60)}&rdquo;
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
          {result.inserted > 0 && (
            <Link
              href="/admin/questions"
              className="inline-block mt-3 text-sm text-brand-600 hover:underline font-medium"
            >
              → Lihat soal yang diimpor
            </Link>
          )}
        </div>
      )}
    </form>
  )
}
