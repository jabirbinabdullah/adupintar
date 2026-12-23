import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import StatusBadge from '@/components/StatusBadge'

const EVENT_LABEL: Record<string, string> = {
  TAB_SWITCH: 'Pindah Tab',
  WINDOW_BLUR: 'Jendela Tidak Fokus',
  COPY_ATTEMPT: 'Percobaan Copy',
  PASTE_ATTEMPT: 'Percobaan Paste',
}

export default async function AttemptDetailPage({
  params,
}: {
  params: Promise<{ id: string; attemptId: string }>
}) {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const { id, attemptId } = await params

  const attempt = await prisma.assessmentAttempt.findUnique({
    where: { id: attemptId },
    include: {
      user: {
        select: { name: true, email: true, kelas: { select: { name: true, nickname: true } } },
      },
      assessment: { select: { title: true } },
    },
  })
  if (!attempt || attempt.assessmentId !== id) notFound()

  const [answers, cheatEvents] = await Promise.all([
    prisma.assessmentAnswer.findMany({
      where: { attemptId },
      include: { question: { select: { content: true, options: true, correctAnswer: true } } },
    }),
    prisma.antiCheatEvent.findMany({ where: { attemptId }, orderBy: { occurredAt: 'asc' } }),
  ])

  const cheatCounts = cheatEvents.reduce<Record<string, number>>((acc, e) => {
    acc[e.type] = (acc[e.type] ?? 0) + 1
    return acc
  }, {})

  return (
    <NavbarWrapper>
      <div className="mb-6">
        <p className="text-sm text-gray-500 mb-1">
          <Link href="/admin" className="hover:text-brand-600">
            Admin
          </Link>{' '}
          ·{' '}
          <Link href="/admin/assessments" className="hover:text-brand-600">
            Ujian
          </Link>{' '}
          ·{' '}
          <Link href={`/admin/assessments/${id}/rekap`} className="hover:text-brand-600">
            Rekap
          </Link>{' '}
          · {attempt.user.name}
        </p>
        <h1 className="text-2xl font-bold text-gray-900">
          {attempt.user.name}{' '}
          <span className="text-gray-400 font-normal text-lg">— {attempt.assessment.title}</span>
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          {attempt.user.email} · {attempt.user.kelas?.nickname ?? attempt.user.kelas?.name ?? '-'} ·
          Skor: <strong>{attempt.score ?? '-'}</strong>
        </p>
      </div>

      {cheatEvents.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6">
          <p className="text-sm font-semibold text-red-700 mb-2">
            ⚠ {cheatEvents.length} event anti-cheat tercatat
          </p>
          <div className="flex gap-3 flex-wrap mb-3">
            {Object.entries(cheatCounts).map(([type, count]) => (
              <span key={type} className="text-xs bg-white border border-red-200 rounded px-2 py-1">
                {EVENT_LABEL[type] ?? type}: <strong>{count}</strong>
              </span>
            ))}
          </div>
          <div className="max-h-40 overflow-y-auto text-xs text-red-800 space-y-1">
            {cheatEvents.map((e) => (
              <p key={e.id}>
                {new Date(e.occurredAt).toLocaleTimeString('id-ID')} —{' '}
                {EVENT_LABEL[e.type] ?? e.type}
              </p>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-3">
        {answers.map((a, idx) => {
          const options = Array.isArray(a.question.options)
            ? (a.question.options as string[])
            : null
          const correctText =
            options?.[Number(a.question.correctAnswer)] ?? a.question.correctAnswer
          return (
            <div key={a.id} className="bg-white border border-gray-200 rounded-xl p-4">
              <div className="flex items-start justify-between gap-3 mb-2">
                <p className="text-sm text-gray-800 flex-1">
                  <span className="text-gray-400">{idx + 1}.</span> {a.question.content}
                </p>
                {a.isCorrect === null ? (
                  // Masih dikerjakan: belum ada yang perlu dinilai
                  attempt.status !== 'IN_PROGRESS' && (
                    <StatusBadge
                      status="GRADING_PENDING"
                      label="Menunggu dinilai"
                      variant="tag"
                      className="flex-shrink-0"
                    />
                  )
                ) : (
                  <StatusBadge
                    status={
                      a.isCorrect
                        ? 'GRADING_CORRECT'
                        : a.pointsAwarded
                          ? 'GRADING_PARTIAL'
                          : 'GRADING_WRONG'
                    }
                    label={`+${a.pointsAwarded ?? 0}`}
                    variant="tag"
                    className="flex-shrink-0"
                  />
                )}
              </div>
              <p className="text-xs text-gray-500">
                Jawaban siswa: <strong>{a.answer ?? '(tidak dijawab)'}</strong>
              </p>
              {a.isCorrect === false && (
                <p className="text-xs text-gray-500">
                  Jawaban benar: <strong className="text-green-700">{correctText}</strong>
                </p>
              )}
            </div>
          )
        })}
      </div>
    </NavbarWrapper>
  )
}
