import NavbarWrapper from '@/components/NavbarWrapper'
import { SkeletonHeader, SkeletonRows } from '@/components/skeletons/Skeleton'

export default function Loading() {
  return (
    <NavbarWrapper wide>
      <SkeletonHeader withBack />
      <SkeletonRows count={10} />
    </NavbarWrapper>
  )
}
