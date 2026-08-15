import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import StatusBadge from '@/components/StatusBadge'
import type { BadgeTone } from '@/lib/badges'

const TYPE_LABEL: Record<string, string> = {
  PRETEST: 'Pretest',
  POSTTEST: 'Posttest',
  HARIAN: 'Ujian Harian',
  AKHIR_SEMESTER: 'Ujian Akhir Semester',
}

function statusOf(a: {
  windowStart: Date
  windowEnd: Date
  myAttempt: { status: string; score: number | null } | null
}): { label: string; tone: BadgeTone } {
  if (a.myAttempt) {
    if (a.myAttempt.status === 'IN_PROGRESS') {
      return { label: 'Sedang Dikerjakan', tone: 'info' }
    }
    return {
      label: `Selesai — Skor ${a.myAttempt.score ?? '-'}`,
      tone: 'success',
    }
  }
  const now = new Date()
  if (now < a.windowStart) return { label: 'Belum Dibuka', tone: 'neutral' }
  if (now > a.windowEnd) return { label: 'Sudah Berakhir', tone: 'danger' }
  return { label: 'Tersedia — Mulai Sekarang', tone: 'brand' }
}

export default async function AssessmentsPage() {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { kelasId: true },
  })

  const assessments = user?.kelasId
    ? await prisma.assessment.findMany({
        where: { status: 'PUBLISHED', targets: { some: { kelasId: user.kelasId } } },
        orderBy: { windowStart: 'asc' },
        select: {
          id: true,
          title: true,
          type: true,
          windowStart: true,
          windowEnd: true,
          durationMinutes: true,
          attempts: {
            where: { userId: session.user.id },
            select: { status: true, score: true },
          },
        },
      })
    : []

  return (
    <NavbarWrapper>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Ujian</h1>
        <p className="text-sm text-gray-500 mt-0.5">Daftar ujian untuk kelasmu</p>
      </div>

      {!user?.kelasId ? (
        <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
          Kamu belum terdaftar di kelas manapun. Hubungi admin sekolahmu.
        </div>
      ) : assessments.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
          Belum ada ujian untuk kelasmu saat ini.
        </div>
      ) : (
        <div className="space-y-3">
          {assessments.map((a) => {
            const myAttempt = a.attempts[0] ?? null
            const status = statusOf({ ...a, myAttempt })
            return (
              <Link
                key={a.id}
                href={`/assessments/${a.id}`}
                className="block bg-white border border-gray-200 rounded-xl p-4 hover:border-brand-300 hover:shadow-sm transition-all"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-gray-900 truncate">{a.title}</p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {TYPE_LABEL[a.type]} · {a.durationMinutes} menit ·{' '}
                      {new Date(a.windowStart).toLocaleString('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      –{' '}
                      {new Date(a.windowEnd).toLocaleString('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                  <StatusBadge
                    status="assessment-window"
                    tone={status.tone}
                    label={status.label}
                    variant="tag"
                    className="flex-shrink-0 font-medium"
                  />
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </NavbarWrapper>
  )
}
