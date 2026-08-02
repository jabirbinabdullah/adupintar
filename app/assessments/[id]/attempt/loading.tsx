import NavbarWrapper from '@/components/NavbarWrapper'
import { SkeletonBlock } from '@/components/skeletons/Skeleton'

export default function Loading() {
  return (
    <NavbarWrapper>
      <SkeletonBlock className="h-10 w-full mb-4" />
      <SkeletonBlock className="h-64 w-full" />
    </NavbarWrapper>
  )
}
