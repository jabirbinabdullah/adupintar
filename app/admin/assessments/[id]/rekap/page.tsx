import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import StatusBadge from '@/components/StatusBadge'
import { computeAssessmentMaxScore, loadAttemptEnforceExpiry } from '@/lib/assessment'

const STATUS_LABEL: Record<string, string> = {
  IN_PROGRESS: 'Sedang Mengerjakan',
  SUBMITTED: 'Sudah Disubmit',
  AUTO_SUBMITTED: 'Waktu Habis',
}

export default async function AssessmentRekapPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const { id } = await params

  const assessment = await prisma.assessment.findUnique({
    where: { id },
    include: { _count: { select: { questions: true } } },
  })
  if (!assessment) notFound()

  const pendingGradingCount = await prisma.assessmentAnswer.count({
    where: { attempt: { assessmentId: id }, answer: { not: null }, isCorrect: null },
  })

  // Lazy sweep — finalisasi attempt yang expiresAt-nya sudah lewat tapi belum
  // tersentuh request lain (lihat lib/assessment.ts).
  const stale = await prisma.assessmentAttempt.findMany({
    where: { assessmentId: id, status: 'IN_PROGRESS', expiresAt: { lt: new Date() } },
    select: { id: true },
  })
  await Promise.all(stale.map((a) => loadAttemptEnforceExpiry(a.id)))

  const attempts = await prisma.assessmentAttempt.findMany({
    where: { assessmentId: id },
    orderBy: { startedAt: 'desc' },
    include: {
      user: {
        select: { name: true, email: true, kelas: { select: { name: true, nickname: true } } },
      },
      _count: {
        select: {
          cheatEvents: true,
          answers: { where: { answer: { not: null }, isCorrect: null } },
        },
      },
    },
  })

  const maxScore = await computeAssessmentMaxScore(id)

  return (
    <NavbarWrapper wide>
      <div className="flex items-center justify-between mb-6">
        <div>
          <p className="text-sm text-gray-500 mb-1">
            <Link href="/admin" className="hover:text-brand-600">
              Admin
            </Link>{' '}
            ·{' '}
            <Link href="/admin/assessments" className="hover:text-brand-600">
              Ujian
            </Link>{' '}
            · Rekap
          </p>
          <h1 className="text-2xl font-bold text-gray-900">{assessment.title}</h1>
        </div>
        <a
          href={`/api/admin/assessments/${id}/export`}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-lg"
        >
          ⬇ Export Excel
        </a>
      </div>

      {pendingGradingCount > 0 && (
        <Link
          href={`/admin/assessments/${id}/grading`}
          className="flex items-center justify-between bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-4 hover:bg-amber-100"
        >
          <p className="text-sm text-amber-800">
            {pendingGradingCount} jawaban Isian Singkat menunggu dinilai manual.
          </p>
          <span className="text-xs font-semibold text-amber-800">Nilai sekarang →</span>
        </Link>
      )}

      {attempts.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
          Belum ada siswa yang mengerjakan ujian ini.
        </div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-2.5">Nama</th>
                <th className="text-left px-4 py-2.5">Kelas</th>
                <th className="text-left px-4 py-2.5">Status</th>
                <th className="text-left px-4 py-2.5">Skor</th>
                <th className="text-left px-4 py-2.5">Anti-Cheat</th>
                <th className="text-left px-4 py-2.5">Submit</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {attempts.map((a) => (
                <tr key={a.id} className="hover:bg-gray-50">
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-gray-900">{a.user.name}</p>
                    <p className="text-xs text-gray-400">{a.user.email}</p>
                  </td>
                  <td className="px-4 py-2.5 text-gray-600">
                    {a.user.kelas?.nickname ?? a.user.kelas?.name ?? '-'}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={a.status} variant="tag" label={STATUS_LABEL[a.status]} />
                  </td>
                  <td className="px-4 py-2.5 text-gray-800 font-medium">
                    {a.score ?? '-'}
                    {a.score !== null && <span className="text-gray-400"> / {maxScore}</span>}
                    {a._count.answers > 0 && (
                      <StatusBadge
                        status="GRADING_PENDING"
                        label={`${a._count.answers} menunggu dinilai`}
                        variant="tag"
                        className="block w-fit mt-0.5 font-normal"
                      />
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    {a._count.cheatEvents > 0 ? (
                      <span className="text-xs text-red-600 font-medium">
                        {a._count.cheatEvents} event
                      </span>
                    ) : (
                      <span className="text-xs text-gray-400">-</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-gray-500 text-xs">
                    {a.submittedAt
                      ? new Date(a.submittedAt).toLocaleString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '-'}
                  </td>
                  <td className="px-4 py-2.5">
                    <Link
                      href={`/admin/assessments/${id}/rekap/${a.id}`}
                      className="text-xs text-brand-600 hover:underline"
                    >
                      Detail →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </NavbarWrapper>
  )
}
