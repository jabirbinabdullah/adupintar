'use client'

import { useState, useTransition } from 'react'

export default function FollowButton({
  targetId,
  initialFollowing,
}: {
  targetId: string
  initialFollowing: boolean
}) {
  const [following, setFollowing] = useState(initialFollowing)
  const [pending, startTransition] = useTransition()

  const toggle = () => {
    startTransition(async () => {
      const method = following ? 'DELETE' : 'POST'
      const res = await fetch(`/api/users/${targetId}/follow`, { method })
      if (res.ok) setFollowing((f) => !f)
    })
  }

  return (
    <button
      onClick={toggle}
      disabled={pending}
      className={`text-sm font-semibold px-4 py-1.5 rounded-full border transition-colors disabled:opacity-50 ${
        following
          ? 'border-gray-300 text-gray-600 hover:border-red-300 hover:text-red-500 hover:bg-red-50'
          : 'border-brand-500 text-brand-600 hover:bg-brand-50'
      }`}
    >
      {pending ? '...' : following ? 'Mengikuti' : 'Ikuti'}
    </button>
  )
}
