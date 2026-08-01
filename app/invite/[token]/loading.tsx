import NavbarWrapper from '@/components/NavbarWrapper'
import { SkeletonBlock } from '@/components/skeletons/Skeleton'

export default function Loading() {
  return (
    <NavbarWrapper>
      <SkeletonBlock className="h-6 w-56 mb-4" />
      <SkeletonBlock className="h-40 w-full" />
    </NavbarWrapper>
  )
}
