import NavbarWrapper from '@/components/NavbarWrapper'
import { SkeletonBlock, SkeletonCards } from '@/components/skeletons/Skeleton'

export default function Loading() {
  return (
    <NavbarWrapper>
      <SkeletonBlock className="h-48 w-full rounded-2xl mb-10" />
      <SkeletonBlock className="h-6 w-48 mb-4" />
      <SkeletonCards count={3} />
    </NavbarWrapper>
  )
}
