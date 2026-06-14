import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'

const diffColor: Record<string, string> = {
  EASY: 'bg-green-100 text-green-700',
  MEDIUM: 'bg-yellow-100 text-yellow-700',
  HARD: 'bg-red-100 text-red-700',
}
const diffLabel: Record<string, string> = { EASY: 'Mudah', MEDIUM: 'Sedang', HARD: 'Sulit' }
const typeLabel: Record<string, string> = {
  MULTIPLE_CHOICE: 'PG',
  TRUE_FALSE: 'B/S',
  SHORT_ANSWER: 'Isian',
}

export default async function QuestionsPage({
  searchParams,
}: {
  searchParams: {
    categoryId?: string
    difficulty?: string
    type?: string
    q?: string
    page?: string
  }
}) {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const page = Math.max(1, Number(searchParams.page ?? 1))
  const take = 20

  const where = {
    ...(searchParams.categoryId ? { categoryId: searchParams.categoryId } : {}),
    ...(searchParams.difficulty
      ? { difficulty: searchParams.difficulty as 'EASY' | 'MEDIUM' | 'HARD' }
      : {}),
    ...(searchParams.type ? { type: searchParams.type as 'MULTIPLE_CHOICE' | 'TRUE_FALSE' } : {}),
    ...(searchParams.q
      ? { content: { contains: searchParams.q, mode: 'insensitive' as const } }
      : {}),
    archived: false,
  }

  const [questions, total, categories] = await Promise.all([
    prisma.question.findMany({
      where,
      include: { category: true },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * take,
      take,
    }),
    prisma.question.count({ where }),
    prisma.category.findMany({ orderBy: { name: 'asc' } }),
  ])

  const pages = Math.ceil(total / take)
  const buildUrl = (params: Record<string, string>) => {
    const sp = new URLSearchParams({ ...searchParams, ...params })
    return `/admin/questions?${sp.toString()}`
  }

  return (
    <NavbarWrapper>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Bank Soal</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            <Link href="/admin" className="hover:text-brand-600">
              Admin
            </Link>{' '}
            · Bank Soal · {total} soal
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/api/admin/questions/template"
            className="px-3 py-2 border border-gray-300 hover:bg-gray-50 text-gray-600 text-sm font-medium rounded-lg transition-colors"
          >
            ⬇ Template
          </Link>
          <Link
            href="/admin/questions/import"
            className="px-3 py-2 border border-brand-300 bg-brand-50 hover:bg-brand-100 text-brand-700 text-sm font-medium rounded-lg transition-colors"
          >
            📥 Import XLSX
          </Link>
          <Link
            href="/admin/questions/generate"
            className="px-3 py-2 border border-purple-300 bg-purple-50 hover:bg-purple-100 text-purple-700 text-sm font-medium rounded-lg transition-colors"
          >
            ✨ Generate AI
          </Link>
          <Link
            href="/admin/questions/new"
            className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-lg transition-colors"
          >
            + Tambah Soal
          </Link>
        </div>
      </div>

      <div className="flex gap-5">
        {/* Sidebar filter */}
        <div className="w-44 flex-shrink-0 space-y-4">
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase mb-2">Kategori</p>
            <div className="space-y-1">
              <Link
                href={buildUrl({ categoryId: '', page: '1' })}
                className={`block text-sm px-2 py-1 rounded ${!searchParams.categoryId ? 'bg-brand-50 text-brand-700 font-medium' : 'text-gray-600 hover:bg-gray-50'}`}
              >
                Semua
              </Link>
              {categories.map((c) => (
                <Link
                  key={c.id}
                  href={buildUrl({ categoryId: c.id, page: '1' })}
                  className={`block text-sm px-2 py-1 rounded truncate ${searchParams.categoryId === c.id ? 'bg-brand-50 text-brand-700 font-medium' : 'text-gray-600 hover:bg-gray-50'}`}
                >
                  {c.icon} {c.name}
                </Link>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase mb-2">Kesulitan</p>
            {(['', 'EASY', 'MEDIUM', 'HARD'] as const).map((d) => (
              <Link
                key={d}
                href={buildUrl({ difficulty: d, page: '1' })}
                className={`block text-sm px-2 py-1 rounded ${searchParams.difficulty === d || (!searchParams.difficulty && d === '') ? 'bg-brand-50 text-brand-700 font-medium' : 'text-gray-600 hover:bg-gray-50'}`}
              >
                {d === '' ? 'Semua' : diffLabel[d]}
              </Link>
            ))}
          </div>

          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase mb-2">Tipe</p>
            {(['', 'MULTIPLE_CHOICE', 'TRUE_FALSE'] as const).map((t) => (
              <Link
                key={t}
                href={buildUrl({ type: t, page: '1' })}
                className={`block text-sm px-2 py-1 rounded ${searchParams.type === t || (!searchParams.type && t === '') ? 'bg-brand-50 text-brand-700 font-medium' : 'text-gray-600 hover:bg-gray-50'}`}
              >
                {t === '' ? 'Semua' : typeLabel[t]}
              </Link>
            ))}
          </div>
        </div>

        {/* Tabel */}
        <div className="flex-1">
          {/* Pencarian */}
          <form method="GET" action="/admin/questions" className="mb-4 flex gap-2">
            <input
              name="q"
              defaultValue={searchParams.q ?? ''}
              placeholder="Cari teks soal..."
              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
            {searchParams.categoryId && (
              <input type="hidden" name="categoryId" value={searchParams.categoryId} />
            )}
            {searchParams.difficulty && (
              <input type="hidden" name="difficulty" value={searchParams.difficulty} />
            )}
            {searchParams.type && <input type="hidden" name="type" value={searchParams.type} />}
            <button
              type="submit"
              className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm rounded-lg font-medium transition-colors"
            >
              Cari
            </button>
          </form>

          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-500 uppercase text-xs border-b border-gray-200">
                <tr>
                  {['Soal', 'Kategori', 'Tipe', 'Kesulitan', 'Poin', 'Tindakan'].map((h) => (
                    <th key={h} className="px-4 py-3 text-left font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {questions.map((q) => (
                  <tr key={q.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 max-w-xs">
                      <p className="text-gray-900 line-clamp-2">{q.content}</p>
                      {q.imageUrl && (
                        <span className="text-xs text-blue-500 mt-0.5 block">📷 ada gambar</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className="text-xs font-medium px-2 py-0.5 rounded-full"
                        style={{ background: `${q.category.color}20`, color: q.category.color }}
                      >
                        {q.category.icon} {q.category.name}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-500">{typeLabel[q.type]}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-medium px-2 py-0.5 rounded-full ${diffColor[q.difficulty]}`}
                      >
                        {diffLabel[q.difficulty]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-600 font-medium">{q.points}</td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/questions/${q.id}/edit`}
                        className="text-xs font-medium text-brand-600 hover:underline"
                      >
                        Edit
                      </Link>
                    </td>
                  </tr>
                ))}
                {questions.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-gray-400">
                      Belum ada soal yang cocok.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {pages > 1 && (
            <div className="flex gap-2 justify-center mt-4">
              {page > 1 && (
                <Link
                  href={buildUrl({ page: String(page - 1) })}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm hover:bg-gray-50"
                >
                  ← Sebelumnya
                </Link>
              )}
              <span className="px-3 py-1.5 text-sm text-gray-500">
                Halaman {page} / {pages}
              </span>
              {page < pages && (
                <Link
                  href={buildUrl({ page: String(page + 1) })}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm hover:bg-gray-50"
                >
                  Berikutnya →
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
    </NavbarWrapper>
  )
}
