// Server Component wrapper — keeps layout as server while Navbar is client
import Navbar from './Navbar'

type Props = {
  children: React.ReactNode
  /** Kolom lebih lebar (max-w-6xl) untuk halaman berisi tabel/leaderboard padat —
   *  default (max-w-4xl) tetap dipakai untuk halaman prose/kartu seperti biasa. */
  wide?: boolean
}

export default function NavbarWrapper({ children, wide = false }: Props) {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className={`flex-1 ${wide ? 'max-w-6xl' : 'max-w-4xl'} mx-auto w-full px-4 py-8`}>
        {children}
      </main>
    </div>
  )
}
