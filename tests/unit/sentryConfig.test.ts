import { beforeEach, describe, expect, it, vi } from 'vitest'

const init = vi.fn()
vi.mock('@sentry/nextjs', () => ({ init }))

describe('konfigurasi Sentry', () => {
  beforeEach(() => {
    vi.resetModules()
    init.mockClear()
  })

  it.each([
    ['client', () => import('../../sentry.client.config')],
    ['server', () => import('../../sentry.server.config')],
    ['edge', () => import('../../sentry.edge.config')],
  ])('%s tidak mengumpulkan data pribadi', async (_runtime, muat) => {
    await muat()

    expect(init).toHaveBeenCalledTimes(1)
    expect(init.mock.calls[0][0].dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpBodies: [],
      databaseQueryData: false,
    })
  })
})
