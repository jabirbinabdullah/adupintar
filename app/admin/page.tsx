import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import NavbarWrapper from '@/components/NavbarWrapper'
import {
  ClipboardList,
  School,
  Layers,
  Trophy,
  FileEdit,
  FileText,
  Users,
} from '@/components/icons'
import MatchChart from './MatchChart'

// Kartu metrik kecil
function StatCard({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5">
      <p className="text-xs font-medium text-gray-400 uppercase tracking-wide">{label}</p>
      <p className="text-3xl font-bold text-gray-900 mt-1">{value}</p>
      {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
    </div>
  )
}

export default async function AdminDashboardPage() {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const [
    totalUsers,
    bannedUsers,
    totalCompetitions,
    activeCompetitions,
    totalMatches,
    finishedMatches,
    totalRegistrations,
    recentMatches,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { banned: true } }),
    prisma.competition.count(),
    prisma.competition.count({ where: { status: 'IN_PROGRESS' } }),
    prisma.match.count(),
    prisma.match.count({ where: { status: 'FINISHED' } }),
    prisma.registration.count(),
    prisma.match.findMany({
      where: {
        status: 'FINISHED',
        createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
      select: { createdAt: true },
      orderBy: { createdAt: 'asc' },
    }),
  ])

  // Agregasi match per hari (7 hari terakhir)
  const matchPerDay: Record<string, number> = {}
  for (let i = 6; i >= 0; i--) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    const key = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })
    matchPerDay[key] = 0
  }
  for (const m of recentMatches) {
    const key = m.createdAt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })
    if (key in matchPerDay) matchPerDay[key]++
  }
  const matchChart = Object.entries(matchPerDay).map(([hari, jumlah]) => ({ hari, jumlah }))

  const finishRate = totalMatches > 0 ? Math.round((finishedMatches / totalMatches) * 100) : 0

  return (
    <NavbarWrapper>
      {/* Header */}
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Admin Dashboard</h1>
          <p className="text-sm text-gray-500 mt-1">Ringkasan statistik platform Adu Pintar</p>
        </div>
        <div className="flex gap-2 flex-wrap justify-end">
          <Link
            href="/admin/schools"
            className="text-sm font-medium px-4 py-2 border border-gray-200 rounded-xl text-gray-600 hover:bg-gray-50 transition-colors"
          >
            Sekolah
          </Link>
          <Link
            href="/admin/kelas"
            className="text-sm font-medium px-4 py-2 border border-gray-200 rounded-xl text-gray-600 hover:bg-gray-50 transition-colors"
          >
            Kelas
          </Link>
          <Link
            href="/admin/competitions"
            className="text-sm font-medium px-4 py-2 border border-gray-200 rounded-xl text-gray-600 hover:bg-gray-50 transition-colors"
          >
            Kompetisi
          </Link>
          <Link
            href="/admin/subscriptions"
            className="text-sm font-medium px-4 py-2 border border-gray-200 rounded-xl text-gray-600 hover:bg-gray-50 transition-colors"
          >
            Langganan
          </Link>
          <Link
            href="/admin/quizzes"
            className="text-sm font-medium px-4 py-2 border border-gray-200 rounded-xl text-gray-600 hover:bg-gray-50 transition-colors"
          >
            Paket Kuis
          </Link>
          <Link
            href="/admin/assessments"
            className="text-sm font-medium px-4 py-2 border border-gray-200 rounded-xl text-gray-600 hover:bg-gray-50 transition-colors"
          >
            Ujian
          </Link>
          <Link
            href="/admin/questions"
            className="text-sm font-medium px-4 py-2 border border-gray-200 rounded-xl text-gray-600 hover:bg-gray-50 transition-colors"
          >
            Bank Soal
          </Link>
          <Link
            href="/admin/users"
            className="text-sm font-medium px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl transition-colors"
          >
            User
          </Link>
        </div>
      </div>

      {/* Kartu metrik */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <StatCard label="Total User" value={totalUsers} sub={`${bannedUsers} dibanned`} />
        <StatCard
          label="Kompetisi"
          value={totalCompetitions}
          sub={`${activeCompetitions} sedang berjalan`}
        />
        <StatCard label="Total Match" value={totalMatches} sub={`${finishRate}% selesai`} />
        <StatCard label="Pendaftaran" value={totalRegistrations} />
      </div>

      {/* Grafik */}
      <MatchChart data={matchChart} />

      {/* Akses cepat */}
      <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-4">
        <Link
          href="/admin/schools"
          className="bg-white border border-gray-200 rounded-2xl p-4 hover:border-brand-300 hover:shadow-sm transition-all group"
        >
          <School className="w-6 h-6 mb-2 text-gray-400 group-hover:text-brand-600" />
          <h3 className="font-semibold text-gray-800 text-sm group-hover:text-brand-700">
            Sekolah
          </h3>
          <p className="text-xs text-gray-400 mt-0.5">Kelola daftar sekolah</p>
        </Link>
        <Link
          href="/admin/kelas"
          className="bg-white border border-gray-200 rounded-2xl p-4 hover:border-brand-300 hover:shadow-sm transition-all group"
        >
          <Layers className="w-6 h-6 mb-2 text-gray-400 group-hover:text-brand-600" />
          <h3 className="font-semibold text-gray-800 text-sm group-hover:text-brand-700">Kelas</h3>
          <p className="text-xs text-gray-400 mt-0.5">Kelola kelas & roster siswa</p>
        </Link>
        <Link
          href="/admin/competitions"
          className="bg-white border border-gray-200 rounded-2xl p-4 hover:border-brand-300 hover:shadow-sm transition-all group"
        >
          <Trophy className="w-6 h-6 mb-2 text-gray-400 group-hover:text-brand-600" />
          <h3 className="font-semibold text-gray-800 text-sm group-hover:text-brand-700">
            Kompetisi
          </h3>
          <p className="text-xs text-gray-400 mt-0.5">Buat & kelola kompetisi</p>
        </Link>
        <Link
          href="/admin/subscriptions"
          className="bg-white border border-gray-200 rounded-2xl p-4 hover:border-brand-300 hover:shadow-sm transition-all group"
        >
          <ClipboardList className="w-6 h-6 mb-2 text-gray-400 group-hover:text-brand-600" />
          <h3 className="font-semibold text-gray-800 text-sm group-hover:text-brand-700">
            Langganan
          </h3>
          <p className="text-xs text-gray-400 mt-0.5">Atur paket Organizer tim</p>
        </Link>
        <Link
          href="/admin/questions"
          className="bg-white border border-gray-200 rounded-2xl p-4 hover:border-brand-300 hover:shadow-sm transition-all group"
        >
          <FileEdit className="w-6 h-6 mb-2 text-gray-400 group-hover:text-brand-600" />
          <h3 className="font-semibold text-gray-800 text-sm group-hover:text-brand-700">
            Bank Soal
          </h3>
          <p className="text-xs text-gray-400 mt-0.5">Input & kelola soal kuis</p>
        </Link>
        <Link
          href="/admin/quizzes"
          className="bg-white border border-gray-200 rounded-2xl p-4 hover:border-brand-300 hover:shadow-sm transition-all group"
        >
          <Layers className="w-6 h-6 mb-2 text-gray-400 group-hover:text-brand-600" />
          <h3 className="font-semibold text-gray-800 text-sm group-hover:text-brand-700">
            Paket Kuis
          </h3>
          <p className="text-xs text-gray-400 mt-0.5">Kurasi & susun paket soal</p>
        </Link>
        <Link
          href="/admin/users"
          className="bg-white border border-gray-200 rounded-2xl p-4 hover:border-brand-300 hover:shadow-sm transition-all group"
        >
          <Users className="w-6 h-6 mb-2 text-gray-400 group-hover:text-brand-600" />
          <h3 className="font-semibold text-gray-800 text-sm group-hover:text-brand-700">User</h3>
          <p className="text-xs text-gray-400 mt-0.5">Filter, ban, reset password</p>
        </Link>
        <Link
          href="/admin/assessments"
          className="bg-white border border-gray-200 rounded-2xl p-4 hover:border-brand-300 hover:shadow-sm transition-all group"
        >
          <FileText className="w-6 h-6 mb-2 text-gray-400 group-hover:text-brand-600" />
          <h3 className="font-semibold text-gray-800 text-sm group-hover:text-brand-700">Ujian</h3>
          <p className="text-xs text-gray-400 mt-0.5">Buat & kelola ujian/asesmen</p>
        </Link>
      </div>
    </NavbarWrapper>
  )
}
