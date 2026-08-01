'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'

type Props = {
  currentUrl: string | null
  name: string
  target: 'user' | 'team'
  label?: string
}

export default function AvatarUpload({ currentUrl, name, target, label = 'Foto Profil' }: Props) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  const initials = name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)

  const displayUrl = preview ?? currentUrl

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setError('')
    setPreview(URL.createObjectURL(file))
    handleUpload(file)
  }

  const handleUpload = async (file: File) => {
    setUploading(true)
    setError('')
    const body = new FormData()
    body.append('avatar', file)

    const res = await fetch(`/api/upload/avatar?target=${target}`, {
      method: 'POST',
      body,
    })
    setUploading(false)

    if (!res.ok) {
      const data = await res.json()
      setError(data.error ?? 'Gagal upload')
      setPreview(null)
      return
    }

    router.refresh()
  }

  return (
    <div className="flex items-center gap-4">
      {/* Avatar circle */}
      <div className="relative w-16 h-16 rounded-full overflow-hidden bg-brand-100 flex items-center justify-center flex-shrink-0">
        {displayUrl ? (
          <Image src={displayUrl} alt={name} fill className="object-cover" />
        ) : (
          <span className="text-lg font-bold text-brand-600">{initials}</span>
        )}
        {uploading && (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
            <svg
              className="w-5 h-5 text-white animate-spin"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
              />
            </svg>
          </div>
        )}
      </div>

      <div>
        <p className="text-sm font-medium text-gray-700 mb-1">{label}</p>
        {error && <p className="text-xs text-red-600 mb-1">{error}</p>}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="text-xs px-3 py-1.5 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 text-gray-600 transition-colors"
        >
          {uploading ? 'Mengupload...' : 'Ganti Foto'}
        </button>
        <p className="text-xs text-gray-400 mt-1">JPG, PNG, WebP — maks. 5 MB</p>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={handleFileChange}
        />
      </div>
    </div>
  )
}
