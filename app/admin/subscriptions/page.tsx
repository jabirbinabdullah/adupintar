import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import NavbarWrapper from '@/components/NavbarWrapper'
import { listTeamSubscriptions } from '@/lib/adminSubscriptions'
import { FREE_MONTHLY_COMPETITION_LIMIT, ORGANIZER_PRICE_IDR } from '@/lib/subscription'
import SubscriptionTable from './SubscriptionTable'

export default async function AdminSubscriptionsPage() {
  const session = await getServerSession(authOptions)
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const teams = await listTeamSubscriptions()

  return (
    <NavbarWrapper wide>
      <Link href="/admin" className="text-sm text-gray-500 hover:text-brand-600 transition-colors">
        ← Dashboard
      </Link>
      <h1 className="text-2xl font-bold text-gray-900 mt-1">Langganan Tim</h1>
      <p className="text-sm text-gray-500 mt-1 mb-6 max-w-2xl">
        Aktifkan Organizer setelah pembayaran tim diterima (Rp{' '}
        {ORGANIZER_PRICE_IDR.toLocaleString('id-ID')}/bulan). Tier gratis dibatasi{' '}
        {FREE_MONTHLY_COMPETITION_LIMIT} kompetisi per bulan.
      </p>
      <SubscriptionTable initialTeams={teams} />
    </NavbarWrapper>
  )
}
