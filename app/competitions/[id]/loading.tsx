import NavbarWrapper from '@/components/NavbarWrapper'
import { SkeletonHeader, SkeletonBlock } from '@/components/skeletons/Skeleton'

export default function Loading() {
  return (
    <NavbarWrapper>
      <SkeletonHeader withBack />
      <SkeletonBlock className="h-40 w-full mb-4" />
      <SkeletonBlock className="h-64 w-full" />
    </NavbarWrapper>
  )
}
