import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/cloudinary', () => ({ default: { uploader: { upload: vi.fn() } } }))
vi.mock('@/lib/prisma', () => ({
  default: {
    team: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    subscription: { upsert: vi.fn() },
    competition: { findUnique: vi.fn(), update: vi.fn() },
    userDemographics: { upsert: vi.fn(), deleteMany: vi.fn() },
  },
}))

import { getServerSession } from 'next-auth'
import prisma from '@/lib/prisma'
import cloudinary from '@/lib/cloudinary'
import listHandler from '@/pages/api/admin/subscriptions/index'
import updateHandler from '@/pages/api/admin/subscriptions/[teamId]'
import brandingHandler from '@/pages/api/teams/branding'
import sponsorHandler from '@/pages/api/competitions/[id]/sponsor'
import demographicsHandler from '@/pages/api/users/demographics'
import { ADMIN, LEADER, makeReq, makeRes } from '../helpers/apiMock'

const PAID = { plan: 'ORGANIZER', status: 'ACTIVE', periodEnd: new Date(Date.now() + 86_400_000) }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getServerSession).mockResolvedValue(ADMIN)
  vi.mocked(prisma.team.findUnique).mockResolvedValue({ id: 'team-1' } as never)
})

describe('/api/admin/subscriptions', () => {
  const put = async (body: object) => {
    const res = makeRes()
    await updateHandler(makeReq('PUT', { query: { teamId: 'team-1' }, body }), res)
    return res
  }
  const VALID = { plan: 'ORGANIZER', status: 'ACTIVE', periodEnd: '2027-01-31' }

  it('hanya admin yang bisa melihat dan mengubah langganan', async () => {
    vi.mocked(getServerSession).mockResolvedValue(LEADER)
    expect((await put(VALID))._status).toBe(403)
    const res = makeRes()
    await listHandler(makeReq('GET'), res)
    expect(res._status).toBe(403)
    expect(prisma.subscription.upsert).not.toHaveBeenCalled()
    expect(prisma.team.findMany).not.toHaveBeenCalled()
  })

  it('menyimpan periodEnd sampai akhir hari WIB', async () => {
    expect((await put(VALID))._status).toBe(200)
    const args = vi.mocked(prisma.subscription.upsert).mock.calls[0][0]
    expect((args.update.periodEnd as Date).toISOString()).toBe('2027-01-31T16:59:59.999Z')
  })

  it.each([
    ['Organizer tanpa tanggal berakhir', { ...VALID, periodEnd: null }],
    ['tanggal tidak ada di kalender', { ...VALID, periodEnd: '2027-13-45' }],
    ['plan tidak dikenal', { ...VALID, plan: 'GOLD' }],
    ['status tidak dikenal', { ...VALID, status: 'PAUSED' }],
  ])('menolak %s', async (_label, body) => {
    expect((await put(body))._status).toBe(400)
    expect(prisma.subscription.upsert).not.toHaveBeenCalled()
  })

  it('404 untuk tim yang tidak ada', async () => {
    vi.mocked(prisma.team.findUnique).mockResolvedValue(null)
    expect((await put(VALID))._status).toBe(404)
  })
})

describe('PATCH /api/teams/branding', () => {
  const patch = async (body: object) => {
    const res = makeRes()
    await brandingHandler(makeReq('PATCH', { body }), res)
    return res
  }
  beforeEach(() => vi.mocked(getServerSession).mockResolvedValue(LEADER))

  it('ditolak untuk tier gratis', async () => {
    vi.mocked(prisma.team.findUnique).mockResolvedValue({ id: 't', subscription: null } as never)
    expect((await patch({ brandName: 'OSIS', brandColor: '#112233' }))._status).toBe(403)
    expect(prisma.team.update).not.toHaveBeenCalled()
  })

  it('tersimpan untuk langganan aktif; nama kosong menjadi null', async () => {
    vi.mocked(prisma.team.findUnique).mockResolvedValue({ id: 't', subscription: PAID } as never)
    expect((await patch({ brandName: '  ', brandColor: '#112233' }))._status).toBe(200)
    expect(prisma.team.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { brandName: null, brandColor: '#112233' } })
    )
  })

  it('menolak warna yang bukan hex (mencegah injeksi CSS)', async () => {
    expect((await patch({ brandName: null, brandColor: 'url(x)' }))._status).toBe(400)
  })
})

describe('/api/competitions/[id]/sponsor', () => {
  const call = async (method: string, body: object = {}) => {
    const res = makeRes()
    await sponsorHandler(makeReq(method, { query: { id: 'c1' }, body }), res)
    return res
  }
  const owned = (subscription: object | null) =>
    vi.mocked(prisma.competition.findUnique).mockResolvedValue({
      organizerTeam: { leaderId: 'leader-1', subscription },
    } as never)
  beforeEach(() => vi.mocked(getServerSession).mockResolvedValue(LEADER))

  it('tier gratis tidak bisa memasang, tetapi tetap bisa menghapus', async () => {
    owned(null)
    expect((await call('PUT', { name: 'Toko' }))._status).toBe(403)
    expect(prisma.competition.update).not.toHaveBeenCalled()
    expect((await call('DELETE'))._status).toBe(200)
  })

  it('menyimpan sponsor untuk langganan aktif tanpa menyentuh logo lama', async () => {
    owned(PAID)
    expect((await call('PUT', { name: 'Toko', url: 'https://toko.example' }))._status).toBe(200)
    expect(prisma.competition.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { sponsorName: 'Toko', sponsorUrl: 'https://toko.example' },
      })
    )
    expect(cloudinary.uploader.upload).not.toHaveBeenCalled()
  })

  it.each([
    ['tautan javascript:', { name: 'Toko', url: 'javascript:alert(1)' }],
    ['logo SVG', { name: 'Toko', logoData: 'data:image/svg+xml;base64,PHN2Zz4=' }],
    ['logo berupa URL jarak jauh', { name: 'Toko', logoData: 'http://169.254.169.254/' }],
  ])('menolak %s', async (_label, body) => {
    owned(PAID)
    expect((await call('PUT', body))._status).toBe(400)
    expect(cloudinary.uploader.upload).not.toHaveBeenCalled()
  })
})

describe('/api/users/demographics', () => {
  const FILLED = { gender: 'FEMALE', birthYear: 2010, country: 'ID', province: 'Jawa Barat' }
  const put = async (body: object) => {
    const res = makeRes()
    await demographicsHandler(makeReq('PUT', { body }), res)
    return res
  }
  beforeEach(() => vi.mocked(getServerSession).mockResolvedValue(LEADER))

  it.each([[{ ...FILLED }], [{ ...FILLED, consent: false }]])(
    'tidak menyimpan apa pun tanpa persetujuan',
    async (body) => {
      expect((await put(body))._status).toBe(400)
      expect(prisma.userDemographics.upsert).not.toHaveBeenCalled()
    }
  )

  it('menyimpan data milik user sendiri', async () => {
    expect((await put({ ...FILLED, consent: true, userId: 'orang-lain' }))._status).toBe(200)
    expect(prisma.userDemographics.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'leader-1' },
        create: { userId: 'leader-1', ...FILLED },
      })
    )
  })

  it('mengosongkan provinsi kalau negaranya bukan Indonesia', async () => {
    const res = await put({ ...FILLED, country: 'MY', consent: true })
    expect(res._json.data).toMatchObject({ country: 'MY', province: null })
  })

  it('mencabut persetujuan menghapus barisnya', async () => {
    const res = makeRes()
    await demographicsHandler(makeReq('DELETE'), res)
    expect(res._status).toBe(200)
    expect(prisma.userDemographics.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'leader-1' },
    })
  })
})
