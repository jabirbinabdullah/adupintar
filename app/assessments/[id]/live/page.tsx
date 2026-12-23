import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { assessmentHasShortAnswer } from '@/lib/assessment'
import NavbarWrapper from '@/components/NavbarWrapper'
import LiveAttemptRunner from './LiveAttemptRunner'

export default async function AssessmentLiveJoinPage({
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
      attempts: {
        where: { userId: session.user.id },
        select: { id: true },
      },
    },
  })

  const isTargeted = assessment?.targets.some((t) => t.kelasId === user?.kelasId) ?? false
  if (!assessment || assessment.status !== 'PUBLISHED' || !isTargeted) notFound()

  // Sudah punya attempt (lewat mode async ATAU sesi live lain) — tidak bisa
  // ikut lagi, arahkan ke halaman detail yang sudah menampilkan status/skor.
  if (assessment.attempts.length > 0) redirect(`/assessments/${id}`)

  // Ujian berisi soal isian hanya bisa dikerjakan lewat mode biasa.
  if (await assessmentHasShortAnswer(id)) redirect(`/assessments/${id}`)

  const now = new Date()
  if (now < assessment.windowStart || now > assessment.windowEnd) {
    redirect(`/assessments/${id}`)
  }

  return (
    <NavbarWrapper>
      <div className="mb-6">
        <p className="text-sm text-gray-500 mb-1">
          <Link href="/assessments" className="hover:text-brand-600">
            Ujian
          </Link>{' '}
          ·{' '}
          <Link href={`/assessments/${id}`} className="hover:text-brand-600">
            {assessment.title}
          </Link>{' '}
          · Sesi Live
        </p>
        <h1 className="text-2xl font-bold text-gray-900">{assessment.title}</h1>
      </div>

      <LiveAttemptRunner
        assessmentId={id}
        blockCopyPaste={assessment.blockCopyPaste}
        detectTabSwitch={assessment.detectTabSwitch}
      />
    </NavbarWrapper>
  )
}
