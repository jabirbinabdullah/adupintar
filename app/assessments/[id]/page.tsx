import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { assessmentHasShortAnswer } from '@/lib/assessment'
import NavbarWrapper from '@/components/NavbarWrapper'
import StartAttemptButton from './StartAttemptButton'

const TYPE_LABEL: Record<string, string> = {
  PRETEST: 'Pretest',
  POSTTEST: 'Posttest',
  HARIAN: 'Ujian Harian',
  AKHIR_SEMESTER: 'Ujian Akhir Semester',
}

export default async function AssessmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')

  const { id } = await params

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { kelasId: true },
  })

  const assessment = await prisma.assessment.findUnique({
    where: { id },
    include: {
      targets: { select: { kelasId: true } },
      _count: { select: { questions: true } },
      attempts: {
        where: { userId: session.user.id },
        select: { id: true, status: true, score: true },
      },
    },
  })

  const isTargeted = assessment?.targets.some((t) => t.kelasId === user?.kelasId) ?? false
  if (!assessment || assessment.status !== 'PUBLISHED' || !isTargeted) notFound()

  const myAttempt = assessment.attempts[0] ?? null
  const now = new Date()
  const windowOpen = now >= assessment.windowStart && now <= assessment.windowEnd
  const liveAvailable = !(await assessmentHasShortAnswer(id))

  return (
    <NavbarWrapper>
      <div className="mb-6">
        <p className="text-sm text-gray-500 mb-1">
          <Link href="/assessments" className="hover:text-brand-600">
            Ujian
          </Link>{' '}
          · {assessment.title}
        </p>
        <h1 className="text-2xl font-bold text-gray-900">{assessment.title}</h1>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-6 max-w-lg">
        {assessment.description && (
          <p className="text-sm text-gray-600 mb-4">{assessment.description}</p>
        )}
        <dl className="text-sm space-y-2 mb-6">
          <div className="flex justify-between">
            <dt className="text-gray-500">Tipe</dt>
            <dd className="text-gray-800 font-medium">{TYPE_LABEL[assessment.type]}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-gray-500">Jumlah Soal</dt>
            <dd className="text-gray-800 font-medium">{assessment._count.questions}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-gray-500">Durasi</dt>
            <dd className="text-gray-800 font-medium">{assessment.durationMinutes} menit</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-gray-500">Jendela Waktu</dt>
            <dd className="text-gray-800 font-medium text-right">
              {new Date(assessment.windowStart).toLocaleString('id-ID', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}{' '}
              –{' '}
              {new Date(assessment.windowEnd).toLocaleString('id-ID', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </dd>
          </div>
        </dl>

        {(assessment.blockCopyPaste || assessment.detectTabSwitch) && (
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 mb-6 text-xs text-yellow-800">
            <p className="font-medium mb-1">⚠ Aturan Ujian</p>
            <ul className="list-disc list-inside space-y-0.5">
              {assessment.detectTabSwitch && (
                <li>Jangan berpindah tab atau aplikasi lain — akan tercatat</li>
              )}
              {assessment.blockCopyPaste && <li>Copy-paste dinonaktifkan selama ujian</li>}
              <li>Timer berjalan otomatis dan tidak bisa dihentikan setelah dimulai</li>
            </ul>
          </div>
        )}

        {myAttempt ? (
          myAttempt.status === 'IN_PROGRESS' ? (
            <Link
              href={`/assessments/${id}/attempt`}
              className="block text-center w-full px-4 py-3 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-lg"
            >
              Lanjutkan Ujian →
            </Link>
          ) : (
            <div className="text-center bg-gray-50 rounded-lg p-4">
              <p className="text-sm text-gray-500">Kamu sudah menyelesaikan ujian ini</p>
              <p className="text-2xl font-bold text-gray-900 mt-1">
                {myAttempt.score ?? '-'} / {assessment._count.questions}
              </p>
            </div>
          )
        ) : windowOpen ? (
          <div className="space-y-2">
            <StartAttemptButton assessmentId={id} />
            {liveAvailable && (
              <Link
                href={`/assessments/${id}/live`}
                className="block text-center w-full px-4 py-2.5 text-sm text-gray-600 hover:text-brand-600 border border-gray-200 hover:border-brand-300 rounded-lg transition-colors"
              >
                Atau ikuti Sesi Live (kalau gurumu sedang menjalankannya sekarang)
              </Link>
            )}
          </div>
        ) : now < assessment.windowStart ? (
          <p className="text-center text-sm text-gray-400 bg-gray-50 rounded-lg p-3">
            Ujian belum dibuka
          </p>
        ) : (
          <p className="text-center text-sm text-gray-400 bg-gray-50 rounded-lg p-3">
            Jendela waktu ujian sudah berakhir
          </p>
        )}
      </div>
    </NavbarWrapper>
  )
}
