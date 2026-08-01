'use client'

import { useState } from 'react'

type ShareData = {
  competitionName: string
  winnerName: string
  imageUrl: string | null
  shareUrl: string
  twitterUrl: string
}

export default function ShareResult({ competitionId }: { competitionId: string }) {
  const [data, setData] = useState<ShareData | null>(null)
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [loading, setLoading] = useState(false)

  const handleOpen = async () => {
    if (!data) {
      setLoading(true)
      const res = await fetch(`/api/competitions/${competitionId}/share`)
      if (res.ok) {
        const json = await res.json()
        setData(json.data)
      }
      setLoading(false)
    }
    setOpen(true)
  }

  const copyLink = async () => {
    if (!data) return
    await navigator.clipboard.writeText(data.shareUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <>
      <button
        onClick={handleOpen}
        disabled={loading}
        className="flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-brand-600 border border-gray-200 rounded-lg px-3 py-1.5 transition-colors disabled:opacity-50"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="w-4 h-4"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"
          />
        </svg>
        {loading ? 'Memuat...' : 'Bagikan'}
      </button>

      {open && data && (
        <div
          className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-gray-900">Bagikan Hasil</h3>
              <button
                onClick={() => setOpen(false)}
                className="text-gray-400 hover:text-gray-600 text-xl leading-none"
              >
                &times;
              </button>
            </div>

            {/* Preview info */}
            <div className="bg-gray-50 rounded-xl p-4 text-sm">
              <p className="font-semibold text-gray-800">{data.competitionName}</p>
              <p className="text-gray-500 mt-0.5">
                Pemenang: <span className="font-medium text-brand-600">{data.winnerName}</span>
              </p>
            </div>

            {/* OG image preview */}
            {data.imageUrl && (
              <div className="rounded-xl overflow-hidden border border-gray-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={data.imageUrl} alt="Share preview" className="w-full object-cover" />
              </div>
            )}

            {/* Tombol aksi */}
            <div className="space-y-2">
              <a
                href={data.twitterUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 w-full py-2.5 bg-black hover:bg-gray-900 text-white font-semibold rounded-xl transition-colors text-sm"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.73-8.835L1.254 2.25H8.08l4.253 5.622 5.911-5.622zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
                Bagikan ke X / Twitter
              </a>

              <button
                onClick={copyLink}
                className="flex items-center justify-center gap-2 w-full py-2.5 border border-gray-300 text-gray-700 hover:bg-gray-50 font-semibold rounded-xl transition-colors text-sm"
              >
                {copied ? (
                  <>✓ Link disalin!</>
                ) : (
                  <>
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="w-4 h-4"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
                      />
                    </svg>
                    Salin Link
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
