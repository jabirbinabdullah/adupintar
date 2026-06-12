'use client'

export default function OfflinePage() {
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4 text-center">
      <div className="w-20 h-20 rounded-2xl bg-brand-600 flex items-center justify-center mb-6 shadow-lg">
        <span className="text-white font-bold text-2xl">AP</span>
      </div>
      <h1 className="text-2xl font-bold text-gray-900 mb-2">Tidak Ada Koneksi</h1>
      <p className="text-gray-500 mb-8 max-w-sm text-sm leading-relaxed">
        Adu Pintar membutuhkan koneksi internet untuk bermain. Periksa koneksi kamu, lalu coba lagi.
      </p>
      <button
        onClick={() => window.location.reload()}
        className="px-6 py-3 bg-brand-600 text-white rounded-xl font-medium hover:bg-brand-700 active:scale-95 transition-all"
      >
        Coba Lagi
      </button>
    </div>
  )
}
