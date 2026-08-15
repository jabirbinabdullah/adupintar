import type { SVGProps } from 'react'
import {
  Trophy,
  Target,
  Flame,
  Star,
  Swords,
  Footprints,
  Medal,
  Handshake,
  Users,
  School,
  Layers,
  FileEdit,
  FileText,
  ClipboardList,
  BarChart,
  Inbox,
  Sparkles,
} from '@/components/icons'

const EMOJI_ICON_MAP: Record<string, (props: SVGProps<SVGSVGElement>) => JSX.Element> = {
  '🏆': Trophy,
  '🎯': Target,
  '🔥': Flame,
  '⭐': Star,
  '⚔️': Swords,
  '🏃': Footprints,
  '🏅': Medal,
  '🤝': Handshake,
  '👥': Users,
  '🏫': School,
  '🎒': Layers,
  '🗂️': Layers,
  '📝': FileEdit,
  '📄': FileText,
  '📋': ClipboardList,
  '📊': BarChart,
  '📭': Inbox,
  '📌': Sparkles,
}

type Props = {
  emoji: string
  className?: string
}

// Ganti karakter emoji dengan ikon SVG yang setara kalau ada di peta —
// kalau tidak dikenal, fallback ke emoji mentah apa adanya (tidak pernah
// hilang total, cuma tidak sekonsisten ikon yang sudah dipetakan).
export default function EmojiIcon({ emoji, className }: Props) {
  const Icon = EMOJI_ICON_MAP[emoji]
  if (!Icon) return <span className={className}>{emoji}</span>
  return <Icon className={className} />
}
