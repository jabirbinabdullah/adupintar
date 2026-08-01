import NavbarWrapper from '@/components/NavbarWrapper'
import { SkeletonBlock, SkeletonForm } from '@/components/skeletons/Skeleton'

export default function Loading() {
  return (
    <NavbarWrapper>
      <div className="flex items-center gap-4 mb-8">
        <SkeletonBlock className="h-20 w-20 rounded-full" />
        <div className="flex-1">
          <SkeletonBlock className="h-6 w-40 mb-2" />
          <SkeletonBlock className="h-4 w-56" />
        </div>
      </div>
      <SkeletonForm fields={3} />
    </NavbarWrapper>
  )
}
