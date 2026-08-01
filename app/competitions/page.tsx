import Link from 'next/link'
import { unstable_cache } from 'next/cache'
import type { Competition } from '@prisma/client'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'

const badge: Record<string, string> = {
  INDIVIDUAL: 'bg-blue-100 text-blue-700',
  TEAM: 'bg-purple-100 text-purple-700',
  SINGLE_ELIMINATION: 'bg-orange-100 text-orange-700',
  ROUND_ROBIN: 'bg-green-100 text-green-700',
  HYBRID: 'bg-gray-100 text-gray-700',
}

// Daftar kompetisi sama untuk semua pengunjung — cache singkat cukup untuk
// menghindari query fresh di tiap klik navigasi.
const getOpenCompetitions = unstable_cache(
  async (): Promise<Competition[]> =>
    prisma.competition.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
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
        <div className="space-y-3">
          {competitions.map((comp) => (
            <div
              key={comp.id}
              className="bg-white border border-gray-200 rounded-xl p-4 flex items-center justify-between hover:shadow-sm transition-shadow"
            >
              <div>
                <h3 className="font-semibold text-gray-900">{comp.name}</h3>
                <div className="flex gap-2 mt-1.5">
                  <span
                    className={`text-xs font-medium px-2 py-0.5 rounded-full ${badge[comp.type]}`}
                  >
                    {comp.type}
                  </span>
                  <span
                    className={`text-xs font-medium px-2 py-0.5 rounded-full ${badge[comp.format]}`}
                  >
                    {comp.format}
                  </span>
                </div>
              </div>
              <Link
                href={`/competitions/${comp.id}`}
                className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                Lihat & Daftar
              </Link>
            </div>
          ))}
        </div>
      )}
    </NavbarWrapper>
  )
}
