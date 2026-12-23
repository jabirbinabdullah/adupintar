import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import StatusBadge from '@/components/StatusBadge'
import CompetitionLifecycleActions from '@/components/competitions/CompetitionLifecycleActions'

export default async function AdminCompetitionsPage() {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')
  if (session.user.role !== 'ADMIN') redirect('/')

  const competitions = await prisma.competition.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      _count: { select: { registrations: true, matches: true } },
      organizerTeam: { select: { name: true } },
    },
  })

  return (
    <NavbarWrapper wide>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Manajemen Kompetisi</h1>
          <p className="text-sm text-gray-500 mt-0.5">Panel admin</p>
        </div>
        <Link
          href="/admin/competitions/new"
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-lg transition-colors"
        >
          + Buat Baru
        </Link>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 uppercase text-xs border-b border-gray-200">
              <tr>
                {[
                  'Nama',
                  'Penyelenggara',
                  'Tipe',
                  'Format',
                  'Status',
                  'Peserta',
                  'Match',
                  'Tindakan',
                ].map((h) => (
                  <th key={h} className="px-4 py-3 text-left font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {competitions.map((comp) => (
                <tr key={comp.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900">
                    <Link
                      href={`/admin/competitions/${comp.id}`}
                      className="hover:text-brand-600 hover:underline"
                    >
                      {comp.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600">
                    {comp.organizerTeam?.name ?? 'Platform'}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={comp.type} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={comp.format} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={comp.status} />
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600">{comp._count.registrations}</td>
                  <td className="px-4 py-3 text-sm text-gray-600">{comp._count.matches}</td>
                  <td className="px-4 py-3">
                    <CompetitionLifecycleActions
                      competitionId={comp.id}
                      status={comp.status}
                      area="admin"
                    />
                  </td>
                </tr>
              ))}
              {competitions.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                    Belum ada kompetisi.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </NavbarWrapper>
  )
}
