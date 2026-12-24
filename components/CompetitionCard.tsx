import Link from 'next/link'
import type { CompetitionType, CompetitionFormat, CompetitionStatus } from '@prisma/client'
import { Medal, Handshake, Target, Users } from '@/components/icons'

type Props = {
  id: string
  name: string
  description: string | null
  posterUrl: string | null
  type: CompetitionType
  format: CompetitionFormat
  status: CompetitionStatus
  participantCount: number
  showRegisterButton?: boolean
  /** Tujuan klik. Default halaman publik kompetisi. */
  href?: string
}

// Warna gradient fallback berdasarkan tipe kompetisi (Opsi C)
const gradientByType: Record<CompetitionType, string> = {
  INDIVIDUAL: 'from-blue-600 to-indigo-700',
  TEAM: 'from-purple-600 to-violet-700',
  QUIZ: 'from-orange-500 to-amber-600',
}

const iconByType: Record<CompetitionType, (props: { className?: string }) => JSX.Element> = {
  INDIVIDUAL: Medal,
  TEAM: Handshake,
  QUIZ: Target,
}

const labelByFormat: Record<CompetitionFormat, string> = {
  SINGLE_ELIMINATION: 'Sistem Gugur',
  ROUND_ROBIN: 'Round Robin',
  HYBRID: 'Hybrid',
  DOUBLE_ELIMINATION: 'Double Elimination',
  SWISS: 'Swiss',
}

const labelByType: Record<CompetitionType, string> = {
  INDIVIDUAL: 'Perorangan',
  TEAM: 'Tim',
  QUIZ: 'Turnamen Kuis',
}

const statusBadge: Record<CompetitionStatus, { label: string; className: string }> = {
  PENDING: {
    label: 'Buka Pendaftaran',
    className: 'bg-yellow-400/20 text-yellow-200 border border-yellow-400/30',
  },
  IN_PROGRESS: {
    label: 'Sedang Berlangsung',
    className: 'bg-green-400/20 text-green-200 border border-green-400/30',
  },
  FINISHED: {
    label: 'Selesai',
    className: 'bg-gray-400/20 text-gray-300 border border-gray-400/30',
  },
}

export default function CompetitionCard({
  id,
  name,
  description,
  posterUrl,
  type,
  format,
  status,
  participantCount,
  showRegisterButton,
  href = `/competitions/${id}`,
}: Props) {
  const badge = statusBadge[status]
  const TypeIcon = iconByType[type]

  return (
    <Link
      href={href}
      className="group block rounded-2xl overflow-hidden border border-gray-200 hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 bg-white"
    >
      {/* ── Poster atau Fallback Gradient ── */}
      <div className="relative overflow-hidden" style={{ aspectRatio: '16/9' }}>
        {posterUrl ? (
          // Opsi A: poster yang di-upload admin
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={posterUrl}
            alt={`Poster ${name}`}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          // Opsi C: fallback CSS gradient
          <div
            className={`w-full h-full bg-gradient-to-br ${gradientByType[type]} flex flex-col items-center justify-center gap-2 group-hover:scale-105 transition-transform duration-300`}
          >
            <TypeIcon className="w-12 h-12 text-white/90" />
            <span className="text-white/80 text-xs font-medium tracking-wide uppercase">
              {labelByType[type]}
            </span>
          </div>
        )}

        {/* Overlay gelap di bawah untuk teks */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />

        {/* Badge status di pojok kiri atas */}
        <span
          className={`absolute top-3 left-3 text-[11px] font-semibold px-2.5 py-1 rounded-full backdrop-blur-sm ${badge.className}`}
        >
          {badge.label}
        </span>

        {/* Jumlah peserta di pojok kanan atas */}
        <span className="absolute top-3 right-3 text-[11px] font-medium px-2 py-1 rounded-full bg-black/30 backdrop-blur-sm text-white/90 flex items-center gap-1">
          <Users className="w-3 h-3" />
          {participantCount} peserta
        </span>
      </div>

      {/* ── Info Bawah ── */}
      <div className="p-4">
        <h3 className="font-bold text-gray-900 text-base leading-snug line-clamp-1 group-hover:text-brand-700 transition-colors">
          {name}
        </h3>

        {description && (
          <p className="text-sm text-gray-500 mt-1 line-clamp-2 leading-relaxed">{description}</p>
        )}

        <div className="flex items-center gap-2 mt-3 flex-wrap">
          <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
            {labelByType[type]}
          </span>
          <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
            {labelByFormat[format]}
          </span>
        </div>

        {showRegisterButton && status === 'PENDING' && (
          <div className="mt-4">
            <span className="block w-full text-center py-2 bg-brand-600 group-hover:bg-brand-700 text-white text-sm font-semibold rounded-xl transition-colors">
              Daftar Sekarang →
            </span>
          </div>
        )}
      </div>
    </Link>
  )
}
