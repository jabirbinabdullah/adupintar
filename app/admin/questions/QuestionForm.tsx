'use client'

import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import type { QuestionType, Difficulty } from '@prisma/client'

type Category = { id: string; name: string; icon: string; color: string }
type InitialData = {
  id?: string
  content?: string
  type?: QuestionType
  options?: string[]
  correctAnswer?: string
  explanation?: string
  difficulty?: Difficulty
  points?: number
  categoryId?: string
  tags?: string[]
  imageUrl?: string | null
}

const inputClass =
  'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500'
const labelClass = 'block text-sm font-medium text-gray-700 mb-1'

export default function QuestionForm({
  categories,
  initial,
}: {
  categories: Category[]
  initial?: InitialData
}) {
  const router = useRouter()
  const isEdit = !!initial?.id

  const [content, setContent] = useState(initial?.content ?? '')
  const [type, setType] = useState<QuestionType>(initial?.type ?? 'MULTIPLE_CHOICE')
  const [options, setOptions] = useState<string[]>(
    initial?.options ?? (initial?.type === 'TRUE_FALSE' ? ['Benar', 'Salah'] : ['', '', '', ''])
  )
  const [correctAnswer, setCorrectAnswer] = useState(initial?.correctAnswer ?? '0')
  const [explanation, setExplanation] = useState(initial?.explanation ?? '')
  const [difficulty, setDifficulty] = useState<Difficulty>(initial?.difficulty ?? 'MEDIUM')
  const [points, setPoints] = useState(initial?.points ?? 1)
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? '')
  const [tagInput, setTagInput] = useState(initial?.tags?.join(', ') ?? '')
  const [imagePreview, setImagePreview] = useState<string | null>(initial?.imageUrl ?? null)
  const [imageData, setImageData] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const handleTypeChange = (t: QuestionType) => {
    setType(t)
    if (t === 'TRUE_FALSE') {
      setOptions(['Benar', 'Salah'])
      setCorrectAnswer('0')
    } else if (t === 'SHORT_ANSWER') {
      setOptions([])
      setCorrectAnswer('')
    } else {
      setOptions(['', '', '', ''])
      setCorrectAnswer('0')
    }
  }

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      setError('Gambar maksimal 5 MB')
      return
    }
    const reader = new FileReader()
    reader.onload = (ev) => {
      const d = ev.target?.result as string
      setImagePreview(d)
      setImageData(d)
    }
    reader.readAsDataURL(file)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    const tags = tagInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)

    const body = {
      content,
      type,
      options:
        type === 'MULTIPLE_CHOICE'
          ? options
          : type === 'TRUE_FALSE'
            ? ['Benar', 'Salah']
            : undefined,
      correctAnswer,
      explanation: explanation || undefined,
      difficulty,
      points,
      categoryId,
      tags,
    }

    const url = isEdit ? `/api/admin/questions/${initial!.id}` : '/api/admin/questions'
    const method = isEdit ? 'PATCH' : 'POST'

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json()

    if (!res.ok) {
      setError(data.error)
      setLoading(false)
      return
    }

    // Upload gambar jika ada yang baru
    if (imageData && data.data?.id) {
      await fetch(`/api/admin/questions/${data.data.id}/image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageData }),
      })
    }

    setLoading(false)
    router.push('/admin/questions')
    router.refresh()
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Teks soal */}
      <div>
        <label className={labelClass}>
          Teks Soal <span className="text-red-400">*</span>
        </label>
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          required
          rows={3}
          className={`${inputClass} resize-none`}
          placeholder="Tulis soal di sini..."
          maxLength={1000}
        />
        <p className="text-xs text-gray-400 mt-1 text-right">{content.length}/1000</p>
      </div>

      {/* Gambar */}
      <div>
        <label className={labelClass}>
          Gambar <span className="text-gray-400 font-normal">(opsional)</span>
        </label>
        <div
          onClick={() => fileRef.current?.click()}
          className="cursor-pointer border-2 border-dashed border-gray-300 hover:border-brand-400 rounded-xl overflow-hidden transition-colors"
          style={{ minHeight: 80 }}
        >
          {imagePreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imagePreview}
              alt="Preview"
              className="w-full max-h-48 object-contain bg-gray-50"
            />
          ) : (
            <div className="flex items-center justify-center gap-2 py-5 text-gray-400 text-sm">
              <span>📷</span>
              <span>Klik untuk upload gambar soal</span>
            </div>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleImageChange}
        />
      </div>

      {/* Tipe */}
      <div>
        <label className={labelClass}>Tipe Soal</label>
        <div className="flex gap-3">
          {(['MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER'] as QuestionType[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => handleTypeChange(t)}
              className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${type === t ? 'bg-brand-600 text-white border-brand-600' : 'border-gray-300 text-gray-600 hover:bg-gray-50'}`}
            >
              {t === 'MULTIPLE_CHOICE'
                ? 'Pilihan Ganda'
                : t === 'TRUE_FALSE'
                  ? 'Benar / Salah'
                  : 'Isian Singkat'}
            </button>
          ))}
        </div>
      </div>

      {/* Pilihan Jawaban */}
      {type === 'SHORT_ANSWER' ? (
        <div>
          <label className={labelClass}>
            Jawaban Benar <span className="text-red-400">*</span>
          </label>
          <input
            value={correctAnswer}
            onChange={(e) => setCorrectAnswer(e.target.value)}
            required
            className={inputClass}
            placeholder="Ketik jawaban yang diterima sebagai benar..."
          />
          <p className="text-xs text-gray-400 mt-1">
            Jawaban peserta akan dibandingkan secara case-insensitive.
          </p>
        </div>
      ) : (
        <div>
          <label className={labelClass}>Pilihan Jawaban & Jawaban Benar</label>
          <div className="space-y-2">
            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setCorrectAnswer(String(idx))}
                  className={`w-7 h-7 rounded-full border-2 flex items-center justify-center text-xs font-bold flex-shrink-0 transition-colors ${correctAnswer === String(idx) ? 'bg-green-500 border-green-500 text-white' : 'border-gray-300 text-gray-400 hover:border-green-400'}`}
                >
                  {String.fromCharCode(65 + idx)}
                </button>
                {type === 'TRUE_FALSE' ? (
                  <span className="flex-1 px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-700">
                    {opt}
                  </span>
                ) : (
                  <input
                    value={opt}
                    onChange={(e) => {
                      const o = [...options]
                      o[idx] = e.target.value
                      setOptions(o)
                    }}
                    required
                    className={`flex-1 ${inputClass}`}
                    placeholder={`Pilihan ${String.fromCharCode(65 + idx)}`}
                  />
                )}
                {correctAnswer === String(idx) && (
                  <span className="text-xs text-green-600 font-medium">✓ Benar</span>
                )}
              </div>
            ))}
          </div>
          <p className="text-xs text-gray-400 mt-2">
            Klik lingkaran huruf untuk menandai jawaban benar.
          </p>
        </div>
      )}

      {/* Penjelasan */}
      <div>
        <label className={labelClass}>
          Penjelasan Jawaban <span className="text-gray-400 font-normal">(opsional)</span>
        </label>
        <textarea
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          rows={2}
          className={`${inputClass} resize-none`}
          placeholder="Jelaskan mengapa jawaban ini benar..."
          maxLength={500}
        />
      </div>

      {/* Kategori, Kesulitan, Poin */}
      <div className="grid grid-cols-3 gap-4">
        <div>
          <label className={labelClass}>
            Kategori <span className="text-red-400">*</span>
          </label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            required
            className={inputClass}
          >
            <option value="">-- Pilih --</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>Kesulitan</label>
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as Difficulty)}
            className={inputClass}
          >
            <option value="EASY">Mudah</option>
            <option value="MEDIUM">Sedang</option>
            <option value="HARD">Sulit</option>
          </select>
        </div>
        <div>
          <label className={labelClass}>Poin (1-10)</label>
          <input
            type="number"
            min={1}
            max={10}
            value={points}
            onChange={(e) => setPoints(Number(e.target.value))}
            className={inputClass}
          />
        </div>
      </div>

      {/* Tags */}
      <div>
        <label className={labelClass}>
          Tag <span className="text-gray-400 font-normal">(pisahkan dengan koma)</span>
        </label>
        <input
          value={tagInput}
          onChange={(e) => setTagInput(e.target.value)}
          className={inputClass}
          placeholder="aljabar, persamaan, kelas-10"
        />
      </div>

      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <div className="flex gap-3 pt-2">
        <button
          type="button"
          onClick={() => router.back()}
          className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-600 hover:bg-gray-50"
        >
          Batal
        </button>
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
        >
          {loading ? 'Menyimpan...' : isEdit ? 'Simpan Perubahan' : 'Buat Soal'}
        </button>
      </div>
    </form>
  )
}
