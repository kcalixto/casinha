import { vi } from 'vitest'
import type { User } from './lib/session'

export const userA: User = { id: 'user-a', name: 'Ana', color: '#3B6FB6', color_bg: '#E3ECF8' }
export const userB: User = { id: 'user-b', name: 'Bruno', color: '#B4492A', color_bg: '#FBE6DE' }

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** Substitui o fetch global; devolve o mock para inspecionar chamadas. */
export function mockFetch(...responses: Array<Response | Promise<Response>>) {
  const fn = vi.fn<typeof fetch>()
  for (const r of responses) fn.mockImplementationOnce(() => Promise.resolve(r))
  vi.stubGlobal('fetch', fn)
  return fn
}
