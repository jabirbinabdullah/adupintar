import Image from 'next/image'
import Avatar from '@/components/Avatar'
import type { CompetitionBranding } from '@/lib/subscription'

type Props = {
  branding: CompetitionBranding
  /** Tanpa sudut membulat & margin, untuk scoreboard layar penuh. */
  flush?: boolean
}

// Identitas tim penyelenggara + sponsor utama (langganan Organizer). Data wajib
// berasal dari resolveBranding() supaya hilang sendiri saat langganan berakhir.
export default function OrganizerBanner({ branding, flush = false }: Props) {
  const { sponsor } = branding
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-3 ${flush ? 'px-8 py-3' : 'px-5 py-4 mb-6 rounded-2xl'}`}
      style={{ backgroundColor: branding.color, color: branding.textColor }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="flex rounded-full bg-white flex-shrink-0">
          <Avatar name={branding.name} url={branding.logoUrl} size={40} />
        </span>
        <div className="min-w-0">
          <p className="text-xs">Diselenggarakan oleh</p>
          <p className="font-bold truncate">{branding.name}</p>
        </div>
      </div>
      {sponsor && (
        <div className="flex items-center gap-3 min-w-0">
          <div className="min-w-0 sm:text-right">
            <p className="text-xs">Sponsor utama</p>
            {sponsor.url ? (
              <a
                href={sponsor.url}
                target="_blank"
                rel="noopener noreferrer nofollow sponsored"
                className="block font-bold truncate underline underline-offset-2"
              >
                {sponsor.name}
              </a>
            ) : (
              <p className="font-bold truncate">{sponsor.name}</p>
            )}
          </div>
          {sponsor.logoUrl && (
            <span className="bg-white rounded-lg p-1.5 flex-shrink-0">
              <Image
                src={sponsor.logoUrl}
                alt={`Logo ${sponsor.name}`}
                width={80}
                height={40}
                className="h-10 w-20 object-contain"
              />
            </span>
          )}
        </div>
      )}
    </div>
  )
}
