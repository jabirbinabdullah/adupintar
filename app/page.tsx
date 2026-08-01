import Link from 'next/link'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { quizzes } from '@/pages/api/quizzes'
import NavbarWrapper from '@/components/NavbarWrapper'
import QuizCard from '@/components/QuizCard'
import CompetitionCard from '@/components/CompetitionCard'

export default async function HomePage() {
  const session = await getServerSession(authOptions)

  // Ambil kompetisi berlangsung dan mendatang beserta jumlah peserta
  const [inProgress, pending, stats] = await Promise.all([
    prisma.competition.findMany({
      where: { status: 'IN_PROGRESS' },
      orderBy: { updatedAt: 'desc' },
      take: 6,
      include: { _count: { select: { registrations: true } } },
    }),
    prisma.competition.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
      take: 4,
      include: { _count: { select: { registrations: true } } },
    }),
    Promise.all([
      prisma.user.count(),
      prisma.competition.count(),
      prisma.match.count({ where: { status: 'FINISHED' } }),
    ]),
  ])

  const [totalUsers, totalCompetitions, totalMatches] = stats

  return (
    <NavbarWrapper>
      {/* ── HERO ─────────────────────────────────────────────────────── */}
      <section className="relative -mx-4 px-4 py-16 mb-10 overflow-hidden rounded-2xl bg-gradient-to-br from-brand-700 via-brand-600 to-indigo-600 text-white">
        {/* dekorasi lingkaran blur */}
        <div className="absolute -top-20 -right-20 w-72 h-72 rounded-full bg-white/5 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 -left-16 w-56 h-56 rounded-full bg-white/5 blur-3xl pointer-events-none" />

        <div className="relative max-w-xl">
          <span className="inline-block text-xs font-semibold px-3 py-1 rounded-full bg-white/20 backdrop-blur-sm mb-4 tracking-wide">
            🏆 Platform Kuis & Kompetisi
          </span>
          <h1 className="text-4xl font-extrabold leading-tight mb-3">
            Tantang Dirimu,
            <br />
            Buktikan Kemampuanmu
          </h1>
          <p className="text-white/80 text-base mb-8 leading-relaxed">
            Ikuti turnamen real-time, daftar kompetisi, dan raih puncak leaderboard bersama ribuan
            pemain lainnya.
          </p>
          <div className="flex flex-wrap gap-3">
            {session ? (
              <>
                <Link
                  href="/competitions"
                  className="px-6 py-2.5 bg-white text-brand-700 font-bold rounded-xl hover:bg-gray-100 transition-colors text-sm"
                >
                  Lihat Kompetisi
                </Link>
                <Link
                  href="/leaderboard"
                  className="px-6 py-2.5 bg-white/20 backdrop-blur-sm text-white font-semibold rounded-xl hover:bg-white/30 transition-colors text-sm border border-white/30"
                >
                  Leaderboard
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/register"
                  className="px-6 py-2.5 bg-white text-brand-700 font-bold rounded-xl hover:bg-gray-100 transition-colors text-sm"
                >
                  Daftar Gratis
                </Link>
                <Link
                  href="/login"
                  className="px-6 py-2.5 bg-white/20 backdrop-blur-sm text-white font-semibold rounded-xl hover:bg-white/30 transition-colors text-sm border border-white/30"
                >
                  Masuk
                </Link>
              </>
            )}
          </div>
        </div>
      </section>

      {/* ── KOMPETISI BERLANGSUNG ─────────────────────────────────────── */}
      {inProgress.length > 0 && (
        <section className="mb-10">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-500" />
                </span>
                Sedang Berlangsung
              </h2>
              <p className="text-sm text-gray-500 mt-0.5">Kompetisi yang saat ini aktif</p>
            </div>
            <Link
              href="/competitions"
              className="text-sm font-medium text-brand-600 hover:underline"
            >
              Lihat semua →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {inProgress.map((comp) => (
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
              />
            ))}
          </div>
        </section>
      )}

      {/* ── KOMPETISI MENDATANG ───────────────────────────────────────── */}
      {pending.length > 0 && (
        <section className="mb-10">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-xl font-bold text-gray-900">Buka Pendaftaran</h2>
              <p className="text-sm text-gray-500 mt-0.5">Daftarkan dirimu sebelum penuh</p>
            </div>
            <Link
              href="/competitions"
              className="text-sm font-medium text-brand-600 hover:underline"
            >
              Lihat semua →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {pending.map((comp) => (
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
        </section>
      )}

      {/* ── KUIS CEPAT ───────────────────────────────────────────────── */}
      <section className="mb-10">
        <div className="mb-4">
          <h2 className="text-xl font-bold text-gray-900">Kuis Cepat</h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Tantang teman secara real-time tanpa perlu mendaftar kompetisi
          </p>
        </div>
        <div className="flex gap-5 flex-wrap">
          {quizzes.map((quiz) => (
            <QuizCard key={quiz.id} quiz={quiz} />
          ))}
        </div>
      </section>

      {/* ── STATISTIK PLATFORM ───────────────────────────────────────── */}
      <section className="rounded-2xl bg-gray-900 text-white px-8 py-8">
        <h2 className="text-base font-semibold text-gray-400 uppercase tracking-widest mb-6 text-center">
          Platform dalam Angka
        </h2>
        <div className="grid grid-cols-3 gap-4 text-center">
          <div>
            <p className="text-4xl font-extrabold text-white">
              {totalUsers.toLocaleString('id-ID')}
            </p>
            <p className="text-sm text-gray-400 mt-1">Pemain Terdaftar</p>
          </div>
          <div className="border-x border-gray-700">
            <p className="text-4xl font-extrabold text-white">
              {totalCompetitions.toLocaleString('id-ID')}
            </p>
            <p className="text-sm text-gray-400 mt-1">Kompetisi Digelar</p>
          </div>
          <div>
            <p className="text-4xl font-extrabold text-white">
              {totalMatches.toLocaleString('id-ID')}
            </p>
            <p className="text-sm text-gray-400 mt-1">Match Selesai</p>
          </div>
        </div>
      </section>
    </NavbarWrapper>
  )
}
