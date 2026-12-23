import { vi } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

// req/res tiruan untuk handler Pages API.
export type MockRes = NextApiResponse & {
  _status: number
  _json: { data?: unknown; error?: string }
}

export function makeRes(): MockRes {
  const res = {
    _status: 0,
    _json: {},
    status(code: number) {
      this._status = code
      return this
    },
    json(body: object) {
      this._json = body
      return this
    },
    setHeader: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
  }
  return res as unknown as MockRes
}

export const makeReq = (
  method: string,
  { body = {}, query = {} }: { body?: unknown; query?: Record<string, string> } = {}
) => ({ method, body, query, headers: {} }) as unknown as NextApiRequest

export const ADMIN = { user: { id: 'admin-1', role: 'ADMIN' } } as never
export const LEADER = { user: { id: 'leader-1', role: 'USER' } } as never
export const OUTSIDER = { user: { id: 'user-9', role: 'USER' } } as never
