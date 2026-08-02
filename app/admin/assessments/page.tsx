import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'

const TYPE_LABEL: Record<string, string> = {
  PRETEST: 'Pretest',
  POSTTEST: 'Posttest',
  HARIAN: 'Ujian Harian',
  AKHIR_SEMESTER: 'Ujian Akhir Semester',
}

const STATUS_STYLE: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-600',
  PUBLISHED: 'bg-green-100 text-green-700',
  CLOSED: 'bg-red-100 text-red-600',
}

const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Draf',
  PUBLISHED: 'Terbit',
  CLOSED: 'Ditutup',
}

export default async function AssessmentsPage() {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const assessments = await prisma.assessment.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      _count: { select: { questions: true, attempts: true } },
      targets: { include: { kelas: { select: { name: true, nickname: true } } } },
    },
  })

  return (
    <NavbarWrapper>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Ujian</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            <Link href="/admin" className="hover:text-brand-600">
              Admin
            </Link>{' '}
            · Ujian
          </p>
        </div>
        <Link
          href="/admin/assessments/new"
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-lg"
        >
          + Buat Ujian
        </Link>
      </div>

      {assessments.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
          Belum ada ujian. Klik &ldquo;+ Buat Ujian&rdquo; untuk mulai.
        </div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-100">
          {assessments.map((a) => (
            <div
              key={a.id}
              className="flex items-center justify-between px-4 py-3 hover:bg-gray-50"
            >
              <Link href={`/admin/assessments/${a.id}/edit`} className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="font-medium text-gray-900 truncate">{a.title}</p>
                  <span className={`text-xs px-1.5 py-0.5 rounded ${STATUS_STYLE[a.status]}`}>
                    {STATUS_LABEL[a.status]}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">
                  {TYPE_LABEL[a.type]} · {a._count.questions} soal · {a._count.attempts} attempt
                  {a.targets.length > 0 && (
                    <> · {a.targets.map((t) => t.kelas.nickname ?? t.kelas.name).join(', ')}</>
                  )}
                </p>
              </Link>
              {a._count.attempts > 0 && (
                <Link
                  href={`/admin/assessments/${a.id}/rekap`}
                  className="text-xs font-medium text-brand-600 hover:underline flex-shrink-0 ml-3"
                >
                  Lihat Rekap →
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
    </NavbarWrapper>
  )
}
