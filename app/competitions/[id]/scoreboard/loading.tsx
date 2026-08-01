import { SkeletonBlock, SkeletonRows } from '@/components/skeletons/Skeleton'

// Full screen tanpa NavbarWrapper — samakan dengan page.tsx (dipakai di proyektor/display)
export default function Loading() {
  return (
    <div className="min-h-screen max-w-5xl mx-auto px-4 py-8">
      <SkeletonBlock className="h-8 w-64 mb-6" />
      <SkeletonRows count={6} />
    </div>
  )
}
