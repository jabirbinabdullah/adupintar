import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import type { Prisma } from '@prisma/client'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import EmojiIcon from '@/components/EmojiIcon'
import { Star, Sparkles, Users } from '@/components/icons'

const sortLabel: Record<string, string> = {
  terbaru: 'Terbaru',
  populer: 'Populer',
  rating: 'Rating Tertinggi',
  pilihan: 'Pilihan Editor',
}

// Discovery kuis publik (Fase 8.3) — kurasi manual ("Pilihan Editor") sengaja
// jadi jalur sort sendiri, terpisah dari sort algoritmik (populer/rating/
// terbaru), bukan dicampur ke dalamnya — lihat riset benchmarking 13 Agu 2026
// soal Sporcle menghindari "rekomendasi kurang nyambung".
export default async function DiscoverQuizPage(props: {
  searchParams: Promise<{ categoryId?: string; sort?: string; page?: string }>
}) {
  const searchParams = await props.searchParams
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')

  const sort = searchParams.sort && sortLabel[searchParams.sort] ? searchParams.sort : 'terbaru'
  const page = Math.max(1, Number(searchParams.page ?? 1))
  const take = 20

  const where: Prisma.QuizWhereInput = {
    isPublic: true,
    isFlagged: false,
    ...(sort === 'pilihan' ? { editorsPick: true } : {}),
    ...(searchParams.categoryId
      ? {
          stages: {
            some: { questions: { some: { question: { categoryId: searchParams.categoryId } } } },
          },
        }
      : {}),
  }

  const orderBy: Prisma.QuizOrderByWithRelationInput =
    sort === 'populer'
      ? { attempts: { _count: 'desc' } }
      : sort === 'rating'
        ? { ratingAvg: 'desc' }
        : { createdAt: 'desc' }

  const [quizzes, total, categories] = await Promise.all([
    prisma.quiz.findMany({
      where,
      orderBy,
      skip: (page - 1) * take,
      take,
      include: {
        createdBy: { select: { name: true } },
        _count: { select: { attempts: true } },
      },
    }),
    prisma.quiz.count({ where }),
    prisma.category.findMany({ orderBy: { name: 'asc' } }),
  ])

  const pages = Math.ceil(total / take)
  const buildUrl = (params: Record<string, string>) => {
    const sp = new URLSearchParams({
      sort,
      ...(searchParams.categoryId ? { categoryId: searchParams.categoryId } : {}),
      ...params,
    })
    return `/quiz/discover?${sp.toString()}`
  }

  return (
    <NavbarWrapper wide>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Jelajahi Kuis</h1>
        <p className="text-sm text-gray-500 mt-0.5">{total} kuis publik dari komunitas</p>
      </div>

      <div className="flex gap-5">
        {/* Sidebar filter */}
        <div className="w-44 flex-shrink-0 space-y-4">
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase mb-2">Urutkan</p>
            <div className="space-y-1">
              {Object.entries(sortLabel).map(([key, label]) => (
                <Link
                  key={key}
                  href={buildUrl({ sort: key, page: '1' })}
                  className={`block text-sm px-2 py-1 rounded ${sort === key ? 'bg-brand-50 text-brand-700 font-medium' : 'text-gray-600 hover:bg-gray-50'}`}
                >
                  {label}
                </Link>
              ))}
            </div>
          </div>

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
                  className={`flex items-center gap-1.5 text-sm px-2 py-1 rounded truncate ${searchParams.categoryId === c.id ? 'bg-brand-50 text-brand-700 font-medium' : 'text-gray-600 hover:bg-gray-50'}`}
                >
                  <EmojiIcon emoji={c.icon} className="w-3.5 h-3.5 flex-shrink-0" />
                  {c.name}
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* Grid kuis */}
        <div className="flex-1">
          {quizzes.length === 0 ? (
            <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
              Belum ada kuis publik yang cocok.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {quizzes.map((quiz) => (
                <Link
                  key={quiz.id}
                  href={`/quiz/discover/${quiz.id}`}
                  className="bg-white border border-gray-200 rounded-xl p-4 hover:shadow-md transition-shadow flex flex-col"
                >
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <h3 className="font-semibold text-gray-900 line-clamp-2">{quiz.name}</h3>
                    {quiz.editorsPick && (
                      <span className="flex items-center gap-1 text-xs font-medium text-amber-600 bg-amber-50 px-2 py-0.5 rounded-lg flex-shrink-0">
                        <Sparkles className="w-3.5 h-3.5" />
                        Pilihan
                      </span>
                    )}
                  </div>
                  {quiz.description && (
                    <p className="text-sm text-gray-500 line-clamp-2 mb-3">{quiz.description}</p>
                  )}
                  <div className="mt-auto flex items-center justify-between text-xs text-gray-400">
                    <span className="flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 text-amber-400" />
                      {quiz.ratingCount > 0
                        ? `${quiz.ratingAvg.toFixed(1)} (${quiz.ratingCount})`
                        : 'Belum dinilai'}
                    </span>
                    <span className="flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {quiz._count.attempts}
                    </span>
                  </div>
                  <p className="text-xs text-gray-400 mt-1">oleh {quiz.createdBy.name}</p>
                </Link>
              ))}
            </div>
          )}

          {pages > 1 && (
            <div className="flex gap-2 justify-center mt-6">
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
