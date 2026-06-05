import type { NextApiRequest, NextApiResponse } from 'next'
import prisma from '@/lib/prisma'
import { generateShareImageUrl } from '@/lib/shareImage'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const competitionId = String(req.query.id)

  const competition = await prisma.competition.findUnique({
    where: { id: competitionId },
    include: {
      matches: {
        where: { status: 'FINISHED', winnerId: { not: null } },
        orderBy: { round: 'desc' },
        take: 1,
        include: {
          winner: {
            include: {
              user: { select: { name: true } },
              team: { select: { name: true } },
            },
          },
        },
      },
    },
  })

  if (!competition) return res.status(404).json({ error: 'Kompetisi tidak ditemukan' })

  const finalMatch = competition.matches[0]
  const winnerName =
    finalMatch?.winner?.user?.name ??
    finalMatch?.winner?.team?.name ??
    'TBD'

  const imageUrl = generateShareImageUrl({
    competitionName: competition.name,
    winnerName,
  })

  const shareUrl = `${process.env.NEXTAUTH_URL ?? ''}/competitions/${competitionId}`

  return res.status(200).json({
    data: {
      competitionName: competition.name,
      winnerName,
      imageUrl,
      shareUrl,
      twitterUrl: `https://twitter.com/intent/tweet?text=${encodeURIComponent(
        `${winnerName} memenangkan kompetisi "${competition.name}" di Adu Pintar! 🏆`
      )}&url=${encodeURIComponent(shareUrl)}`,
    },
  })
}
