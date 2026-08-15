import { toneForStatus, TONE_CLASSES, type BadgeTone } from '@/lib/badges'

type Props = {
  /** Nilai enum Prisma mentah, mis. "IN_PROGRESS" — dipakai untuk resolve warna. */
  status: string
  /** Teks yang ditampilkan. Default ke `status` apa adanya kalau tidak diisi. */
  label?: string
  /** Override tone kalau status ini butuh warna berbeda dari default kanonis. */
  tone?: BadgeTone
  /** "pill" (default, rounded-full) untuk badge berdiri sendiri; "tag" (rounded, lebih rapat)
   *  untuk metadata inline yang tampil beberapa sekaligus dalam satu baris. */
  variant?: 'pill' | 'tag'
  className?: string
}

const VARIANT_SHAPE: Record<'pill' | 'tag', string> = {
  pill: 'rounded-full px-2.5 py-0.5',
  tag: 'rounded px-1.5 py-0.5',
}

// Badge status bersama — satu-satunya tempat yang menerjemahkan status ke warna,
// supaya status yang sama selalu tampil dengan warna yang sama di seluruh app.
export default function StatusBadge({
  status,
  label,
  tone,
  variant = 'pill',
  className = '',
}: Props) {
  const resolvedTone = tone ?? toneForStatus(status)
  return (
    <span
      className={`inline-block text-xs font-medium whitespace-nowrap ${VARIANT_SHAPE[variant]} ${TONE_CLASSES[resolvedTone]} ${className}`}
    >
      {label ?? status}
    </span>
  )
}
