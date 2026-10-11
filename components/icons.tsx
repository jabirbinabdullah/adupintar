// Set ikon inline SVG bersama — stroke currentColor, viewBox 24x24, style konsisten
// dengan ikon lonceng notifikasi yang sudah ada di Navbar.tsx. Dipakai lewat
// EmojiIcon.tsx untuk menggantikan karakter emoji mentah yang sebelumnya jadi
// satu-satunya "sistem ikon" app (lihat audit UI — rendering-nya bergantung
// penuh pada font emoji perangkat, jadi bisa tampil kotak kosong).

import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

const base = {
  xmlns: 'http://www.w3.org/2000/svg',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

export function Trophy(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M8 4h8v5a4 4 0 0 1-8 0V4Z" />
      <path d="M8 5H5a2 2 0 0 0 0 4h1.5M16 5h3a2 2 0 0 1 0 4h-1.5" />
      <path d="M12 13v3" />
      <path d="M9 20h6" />
      <path d="M10 16.5h4l.5 3.5h-5l.5-3.5Z" />
    </svg>
  )
}

export function Close(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M6 18L18 6M6 6l12 12" />
    </svg>
  )
}

export function Target(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function Flame(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 3c1 2.5-1.5 3.5-1.5 6 0 1.4 1 2.5 2.5 2.5s2.5-1 2.5-2.7c1.5 1.3 2.5 3.3 2.5 5.2 0 3.6-2.7 6-5.5 6S6.5 17.6 6.5 14c0-3.1 2-5 3-6.5.6-.9.9-2.6.5-4.5Z" />
    </svg>
  )
}

export function Star(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 3.5l2.47 5.13 5.53.62-4.1 3.86 1.1 5.6L12 15.9l-4.99 2.81 1.1-5.6-4.1-3.86 5.53-.62L12 3.5Z" />
    </svg>
  )
}

export function Swords(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M5 4l6 6M5 4v3.5M5 4h3.5" />
      <path d="M15.5 8.5L21 3M21 3v4M21 3h-4" />
      <path d="M9 10.5L4 15.5V19h3.5L12.5 14" />
      <path d="M13.5 11.5L18 16v3h-3l-4-4" />
    </svg>
  )
}

export function Footprints(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <ellipse cx="9" cy="7.5" rx="2.3" ry="3" />
      <path d="M6.7 10c-.7 1.6-.5 3.4.3 6 .5 1.6-.2 2.5-1.3 2.5-1 0-1.7-.9-1.7-2 0-2.7.9-4.8.9-6.8 0-1 .3-1.7.8-1.7" />
      <ellipse cx="16" cy="13" rx="2.3" ry="3" transform="rotate(15 16 13)" />
      <path d="M14 15.7c-.9 1.5-.9 3.3-.4 5.8.3 1.5-.5 2.3-1.6 2.1-1-.2-1.5-1.2-1.3-2.2.6-2.6 1.8-4.5 2.1-6.4" />
    </svg>
  )
}

export function Medal(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M8 3h8l-2.5 6h-3L8 3Z" />
      <circle cx="12" cy="14.5" r="6.5" />
      <path d="M12 11.5l1.1 2.2 2.4.3-1.75 1.7.4 2.4-2.15-1.15L9.85 18l.4-2.4-1.75-1.7 2.4-.3L12 11.5Z" />
    </svg>
  )
}

export function Handshake(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M2.5 12l3.5-3.5a2 2 0 0 1 2.8 0l1 1" />
      <path d="M21.5 12l-3.5-3.5a2 2 0 0 0-2.8 0l-4.7 4.7a1.4 1.4 0 0 0 2 2l3-3" />
      <path d="M9.3 13.7l1.9 1.9a1.4 1.4 0 0 0 2 0" />
      <path d="M2.5 12l3 3a1.8 1.8 0 0 0 2.5 0M21.5 12l-3 3.5" />
    </svg>
  )
}

export function Users(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 19c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
      <path d="M15.5 5.2a3.2 3.2 0 0 1 0 6.1" />
      <path d="M15.5 13.6c2.8.4 4.5 2.3 4.5 5.4" />
    </svg>
  )
}

export function School(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M3 10.5L12 5l9 5.5-9 4-9-4Z" />
      <path d="M7 12.3V17c0 1.1 2.2 2.5 5 2.5s5-1.4 5-2.5v-4.7" />
      <path d="M20 10.5v5" />
    </svg>
  )
}

export function Layers(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 4l8 4.2-8 4.2-8-4.2L12 4Z" />
      <path d="M4 12.2L12 16.4l8-4.2" />
      <path d="M4 15.8L12 20l8-4.2" />
    </svg>
  )
}

export function FileEdit(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8" />
      <path d="M13 3l6 6" />
      <path d="M13 3v6h6" />
      <path d="M9 14.5l6.5-6.5 2 2-6.5 6.5H9v-2Z" />
    </svg>
  )
}

export function FileText(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
      <path d="M14 3v5h5" />
      <path d="M8.5 13h7M8.5 16.5h7M8.5 9.5h3" />
    </svg>
  )
}

export function ClipboardList(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="6" y="4.5" width="12" height="16" rx="2" />
      <rect x="9" y="3" width="6" height="3" rx="1" />
      <path d="M9 11h6M9 14.5h6M9 18h4" />
    </svg>
  )
}

export function BarChart(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4 20V10M10 20V4M16 20v-7M4 20h16" />
    </svg>
  )
}

export function Inbox(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4 12.5L6.5 5h11L20 12.5" />
      <path d="M4 12.5v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6h-4.5l-1 2h-5l-1-2H4Z" />
    </svg>
  )
}

export function Sparkles(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 3l1.3 3.9L17 8l-3.7 1.1L12 13l-1.3-3.9L7 8l3.7-1.1L12 3Z" />
      <path d="M5 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7L5 15Z" />
      <path d="M18.5 14l.6 1.7 1.7.6-1.7.6-.6 1.7-.6-1.7-1.7-.6 1.7-.6.6-1.7Z" />
    </svg>
  )
}

export function BookOpen(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 6.5C10.5 5 8 4.3 5 4.5v13c3 -0.2 5.5 0.5 7 2 1.5-1.5 4-2.2 7-2v-13c-3-0.2-5.5 0.5-7 2Z" />
      <path d="M12 6.5V19.5" />
    </svg>
  )
}
