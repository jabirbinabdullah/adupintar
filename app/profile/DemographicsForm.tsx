'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { COUNTRIES, GENDER_LABEL, MIN_BIRTH_YEAR, PROVINCES } from '@/lib/demographicOptions'

type Demographics = {
  gender: 'MALE' | 'FEMALE' | null
  birthYear: number | null
  country: string | null
  province: string | null
}

const fieldClass =
  'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-500'
const labelClass = 'block text-sm font-medium text-gray-700 mb-1'

// Profil demografis opsional. Tidak ada nilai yang diisi otomatis dan centang
// persetujuan selalu mulai kosong untuk user yang belum pernah menyetujui.
export default function DemographicsForm({ initial }: { initial: Demographics | null }) {
  const router = useRouter()
  const [gender, setGender] = useState(initial?.gender ?? '')
  const [birthYear, setBirthYear] = useState(initial?.birthYear?.toString() ?? '')
  const [country, setCountry] = useState(initial?.country ?? '')
  const [province, setProvince] = useState(initial?.province ?? '')
  const [consent, setConsent] = useState(initial !== null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const send = async (init: RequestInit, success: string) => {
    setSaving(true)
    setMessage(null)
    const res = await fetch('/api/users/demographics', {
      headers: { 'Content-Type': 'application/json' },
      ...init,
    })
    setSaving(false)
    if (!res.ok) {
      const data = await res.json()
      setMessage({ ok: false, text: data.error || 'Gagal menyimpan data' })
      return false
    }
    setMessage({ ok: true, text: success })
    router.refresh()
    return true
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    send(
      {
        method: 'PUT',
        body: JSON.stringify({
          consent,
          gender: gender || null,
          birthYear: birthYear ? Number(birthYear) : null,
          country: country || null,
          province: country === 'ID' && province ? province : null,
        }),
      },
      'Data tersimpan.'
    )
  }

  const handleWithdraw = async () => {
    if (await send({ method: 'DELETE' }, 'Persetujuan dicabut dan data dihapus.')) {
      setGender('')
      setBirthYear('')
      setCountry('')
      setProvince('')
      setConsent(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-sm text-gray-600">
        Semua isian boleh dikosongkan. Penyelenggara kompetisi dan admin hanya melihat perkiraan
        jumlah per kelompok, tidak pernah data per orang, dan kelompok di bawah 10 orang
        disembunyikan. Persetujuan bisa dicabut kapan saja; data Anda dihapus, tetapi ringkasan yang
        sudah dibuat sebelumnya tidak berubah.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="demo-gender" className={labelClass}>
            Gender
          </label>
          <select
            id="demo-gender"
            value={gender}
            onChange={(e) => setGender(e.target.value)}
            className={fieldClass}
          >
            <option value="">Tidak diisi</option>
            {Object.entries(GENDER_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="demo-year" className={labelClass}>
            Tahun lahir
          </label>
          <input
            id="demo-year"
            type="number"
            min={MIN_BIRTH_YEAR}
            max={new Date().getFullYear() - 5}
            value={birthYear}
            onChange={(e) => setBirthYear(e.target.value)}
            className={fieldClass}
          />
        </div>
        <div>
          <label htmlFor="demo-country" className={labelClass}>
            Negara
          </label>
          <select
            id="demo-country"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className={fieldClass}
          >
            <option value="">Tidak diisi</option>
            {Object.entries(COUNTRIES).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </div>
        {country === 'ID' && (
          <div>
            <label htmlFor="demo-province" className={labelClass}>
              Provinsi
            </label>
            <select
              id="demo-province"
              value={province}
              onChange={(e) => setProvince(e.target.value)}
              className={fieldClass}
            >
              <option value="">Tidak diisi</option>
              {PROVINCES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <label className="flex items-start gap-2 text-sm text-gray-700">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-0.5 rounded border-gray-300"
        />
        <span>
          Saya setuju data ini dipakai untuk statistik gabungan peserta. Jika saya berusia di bawah
          18 tahun, orang tua atau wali saya sudah mengizinkan.
        </span>
      </label>
      {message && (
        <p role="status" className={`text-sm ${message.ok ? 'text-green-700' : 'text-red-600'}`}>
          {message.text}
        </p>
      )}
      <div className="flex gap-2 flex-wrap">
        <button
          type="submit"
          disabled={saving || !consent}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
        >
          {saving ? 'Menyimpan...' : 'Simpan'}
        </button>
        {initial && (
          <button
            type="button"
            onClick={handleWithdraw}
            disabled={saving}
            className="px-4 py-2 text-red-600 hover:bg-red-50 disabled:opacity-50 text-sm font-semibold rounded-lg transition-colors"
          >
            Cabut persetujuan dan hapus data
          </button>
        )}
      </div>
    </form>
  )
}
