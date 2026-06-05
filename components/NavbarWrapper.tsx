// Server Component wrapper — keeps layout as server while Navbar is client
import Navbar from './Navbar'

type Props = { children: React.ReactNode }

export default function NavbarWrapper({ children }: Props) {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-4xl mx-auto w-full px-4 py-8">
        {children}
      </main>
    </div>
  )
}
