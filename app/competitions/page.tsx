import { unstable_cache } from 'next/cache'
import type { Competition } from '@prisma/client'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import CompetitionCard from '@/components/CompetitionCard'

type OpenCompetition = Competition & { _count: { registrations: number } }

// Daftar kompetisi sama untuk semua pengunjung — cache singkat cukup untuk
// menghindari query fresh di tiap klik navigasi.
const getOpenCompetitions = unstable_cache(
  async (): Promise<OpenCompetition[]> =>
    prisma.competition.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { registrations: true } } },
    }),
  ['open-competitions'],
  { revalidate: 30, tags: ['competitions'] }
)

export default async function CompetitionsPage() {
  const competitions = await getOpenCompetitions()

  return (
    <NavbarWrapper>
      <h1 className="text-2xl font-bold text-gray-900 mb-1">Kompetisi Tersedia</h1>
      <p className="text-sm text-gray-500 mb-6">Kompetisi yang saat ini membuka pendaftaran.</p>

      {competitions.length === 0 ? (
        <p className="text-gray-400 text-sm">Belum ada kompetisi yang tersedia.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {competitions.map((comp) => (
            <CompetitionCard
              key={comp.id}
              id={comp.id}
              name={comp.name}
              description={comp.description}
              posterUrl={comp.posterUrl}
              type={comp.type}
              format={comp.format}
              status={comp.status}
              participantCount={comp._count.registrations}
              showRegisterButton
            />
          ))}
        </div>
      )}
    </NavbarWrapper>
  )
}
