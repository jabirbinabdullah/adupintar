// Blok skeleton dasar untuk loading.tsx — dipakai sebagai fallback instan
// saat App Router menunggu query Prisma di Server Component selesai.
export function SkeletonBlock({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse bg-gray-200 rounded ${className}`} />
}

export function SkeletonHeader({ withBack = false }: { withBack?: boolean }) {
  return (
    <div className="mb-6">
      {withBack && <SkeletonBlock className="h-4 w-24 mb-2" />}
      <SkeletonBlock className="h-7 w-56 mb-2" />
      <SkeletonBlock className="h-4 w-72" />
    </div>
  )
}

export function SkeletonCards({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonBlock key={i} className="h-20 w-full" />
      ))}
    </div>
  )
}

export function SkeletonRows({ count = 6 }: { count?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonBlock key={i} className="h-12 w-full" />
      ))}
    </div>
  )
}

export function SkeletonForm({ fields = 4 }: { fields?: number }) {
  return (
    <div className="space-y-4">
      {Array.from({ length: fields }).map((_, i) => (
        <div key={i}>
          <SkeletonBlock className="h-4 w-32 mb-2" />
          <SkeletonBlock className="h-10 w-full" />
        </div>
      ))}
    </div>
  )
}
