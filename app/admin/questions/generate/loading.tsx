import NavbarWrapper from '@/components/NavbarWrapper'
import { SkeletonHeader, SkeletonForm } from '@/components/skeletons/Skeleton'

export default function Loading() {
  return (
    <NavbarWrapper>
      <SkeletonHeader withBack />
      <SkeletonForm fields={4} />
    </NavbarWrapper>
  )
}
