import NavbarWrapper from '@/components/NavbarWrapper'
import { SkeletonHeader, SkeletonCards } from '@/components/skeletons/Skeleton'

export default function Loading() {
  return (
    <NavbarWrapper wide>
      <SkeletonHeader />
      <SkeletonCards count={6} />
    </NavbarWrapper>
  )
}
