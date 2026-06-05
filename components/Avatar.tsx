import Image from 'next/image'

type Props = {
  name: string
  url?: string | null
  size?: number
}

export default function Avatar({ name, url, size = 28 }: Props) {
  const initials = name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)

  return (
    <span
      className="inline-flex items-center justify-center rounded-full bg-brand-100 overflow-hidden flex-shrink-0"
      style={{ width: size, height: size }}
    >
      {url ? (
        <Image src={url} alt={name} width={size} height={size} className="object-cover" />
      ) : (
        <span className="text-brand-600 font-semibold" style={{ fontSize: size * 0.38 }}>
          {initials}
        </span>
      )}
    </span>
  )
}
