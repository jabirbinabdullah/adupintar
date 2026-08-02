import NavbarWrapper from '@/components/NavbarWrapper'
import { SkeletonHeader, SkeletonCards } from '@/components/skeletons/Skeleton'

export default function Loading() {
  return (
    <NavbarWrapper>
      <SkeletonHeader withBack />
      <SkeletonCards count={5} />
    </NavbarWrapper>
  )
}
