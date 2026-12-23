import NavbarWrapper from '@/components/NavbarWrapper'
import { SkeletonForm, SkeletonHeader } from '@/components/skeletons/Skeleton'

export default function Loading() {
  return (
    <NavbarWrapper>
      <SkeletonHeader />
      <SkeletonForm fields={4} />
    </NavbarWrapper>
  )
}
