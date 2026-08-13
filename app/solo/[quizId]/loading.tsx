import NavbarWrapper from '@/components/NavbarWrapper'
import { SkeletonHeader, SkeletonCards } from '@/components/skeletons/Skeleton'

export default function Loading() {
  return (
    <NavbarWrapper>
      <SkeletonHeader />
      <SkeletonCards count={1} />
    </NavbarWrapper>
  )
}
