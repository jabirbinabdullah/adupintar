'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'

type Props = {
  competitionId: string
  initialName: string
  initialUrl: string
  initialLogoUrl: string | null
}

// Batas body API 5 MB; base64 menambah ±33%, jadi file dibatasi 3 MB.
const MAX_LOGO_BYTES = 3 * 1024 * 1024
const inputClass =
  'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500'
const labelClass = 'block text-sm font-medium text-gray-700 mb-1'

export default function SponsorForm({
  competitionId,
  initialName,
  initialUrl,
  initialLogoUrl,
}: Props) {
  const router = useRouter()
  const [name, setName] = useState(initialName)
  const [url, setUrl] = useState(initialUrl)
  const [logoData, setLogoData] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const handleLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > MAX_LOGO_BYTES) {
      setMessage({ ok: false, text: 'Ukuran logo maksimal 3 MB' })
      e.target.value = ''
      return
    }
    const reader = new FileReader()
    reader.onload = () => setLogoData(reader.result as string)
    reader.readAsDataURL(file)
  }

  const send = async (method: 'PUT' | 'DELETE', body: object | null, success: string) => {
    setSaving(true)
    setMessage(null)
    const res = await fetch(`/api/competitions/${competitionId}/sponsor`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    setSaving(false)
    if (!res.ok) {
      const data = await res.json()
      setMessage({ ok: false, text: data.error || 'Gagal menyimpan sponsor' })
      return false
    }
    setLogoData(null)
    setMessage({ ok: true, text: success })
    router.refresh()
    return true
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    send('PUT', { name, url, ...(logoData ? { logoData } : {}) }, 'Sponsor tersimpan.')
  }

  const handleRemove = async () => {
    if (!confirm('Hapus sponsor dari kompetisi ini?')) return
    if (await send('DELETE', null, 'Sponsor dihapus.')) {
      setName('')
      setUrl('')
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div>
        <label htmlFor="sponsor-name" className={labelClass}>
          Nama sponsor
        </label>
        <input
          id="sponsor-name"
          required
          minLength={2}
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="sponsor-url" className={labelClass}>
          Tautan (opsional)
        </label>
        <input
          id="sponsor-url"
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="sponsor-logo" className={labelClass}>
          Logo (opsional)
        </label>
        {initialLogoUrl && !logoData && (
          <Image
            src={initialLogoUrl}
            alt={`Logo ${initialName}`}
            width={120}
            height={60}
            className="h-14 w-auto object-contain mb-2"
          />
        )}
        <input
          id="sponsor-logo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleLogo}
          className="block w-full text-sm text-gray-600"
        />
        <p className="text-xs text-gray-500 mt-1">JPG, PNG, atau WebP, maksimal 3 MB.</p>
      </div>
      {message && (
        <p role="status" className={`text-sm ${message.ok ? 'text-green-700' : 'text-red-600'}`}>
          {message.text}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
        >
          {saving ? 'Menyimpan...' : 'Simpan Sponsor'}
        </button>
        {initialName && (
          <button
            type="button"
            onClick={handleRemove}
            disabled={saving}
            className="px-4 py-2 text-red-600 hover:bg-red-50 disabled:opacity-50 text-sm font-semibold rounded-lg transition-colors"
          >
            Hapus
          </button>
        )}
      </div>
    </form>
  )
}
