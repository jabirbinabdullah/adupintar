import NavbarWrapper from '@/components/NavbarWrapper'
import { SkeletonBlock, SkeletonCards, SkeletonHeader } from '@/components/skeletons/Skeleton'

export default function Loading() {
  return (
    <NavbarWrapper>
      <SkeletonHeader />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
        <SkeletonBlock className="h-36 w-full" />
        <SkeletonBlock className="h-36 w-full" />
      </div>
      <SkeletonCards count={3} />
    </NavbarWrapper>
  )
}
