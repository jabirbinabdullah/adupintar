import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import { getDuelTurnUserId } from '@/lib/duel'
import DuelDetailActions from './DuelDetailActions'

export default async function DuelDetailPage({ params }: { params: Promise<{ duelId: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')

  const { duelId } = await params

  const duel = await prisma.duel.findUnique({
    where: { id: duelId },
    include: {
      quiz: { select: { name: true } },
      challenger: { select: { id: true, name: true } },
      opponent: { select: { id: true, name: true } },
      attempts: { select: { userId: true, status: true, score: true } },
    },
  })
  if (!duel) notFound()
  const userId = session.user.id
  if (userId !== duel.challengerId && userId !== duel.opponentId) notFound()

  const turnUserId = getDuelTurnUserId(duel, duel.attempts)
  const challengerAttempt = duel.attempts.find((a) => a.userId === duel.challengerId) ?? null
  const opponentAttempt = duel.attempts.find((a) => a.userId === duel.opponentId) ?? null

  return (
    <NavbarWrapper>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{duel.quiz.name}</h1>
        <p className="text-sm text-gray-500 mt-0.5">Duel</p>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-6 space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="text-center">
            <p className="text-xs text-gray-400 mb-1">Penantang</p>
            <p className="font-semibold text-gray-900">{duel.challenger.name}</p>
            <p className="text-2xl font-bold text-brand-600 mt-1">
              {challengerAttempt?.status === 'FINISHED' ? (challengerAttempt.score ?? 0) : '–'}
            </p>
          </div>
          <div className="text-center">
            <p className="text-xs text-gray-400 mb-1">Lawan</p>
            <p className="font-semibold text-gray-900">{duel.opponent.name}</p>
            <p className="text-2xl font-bold text-brand-600 mt-1">
              {opponentAttempt?.status === 'FINISHED' ? (opponentAttempt.score ?? 0) : '–'}
            </p>
          </div>
        </div>

        <div className="text-center text-sm text-gray-500">
          Status: <span className="font-medium">{duel.status}</span>
          {duel.status === 'FINISHED' && (
            <span className="ml-2">
              {duel.winnerId === null
                ? '(Seri)'
                : `(Pemenang: ${duel.winnerId === duel.challengerId ? duel.challenger.name : duel.opponent.name})`}
            </span>
          )}
        </div>

        <DuelDetailActions
          duelId={duel.id}
          status={duel.status}
          isOpponent={userId === duel.opponentId}
          isMyTurn={turnUserId === userId}
        />
      </div>
    </NavbarWrapper>
  )
}
