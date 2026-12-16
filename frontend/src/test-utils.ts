import { vi } from 'vitest'
import type { User } from './lib/session'
import type { Task } from './lib/tasks'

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

/** query = url.search ("?by=x"), vazio se não tem */
export type ApiCall = { method: string; path: string; query: string; body: unknown }
type Handler = (call: ApiCall) => Response | Promise<Response>

/**
 * fetch mockado por rota ("GET /tasks"). Cada handler devolve uma Response
 * nova a cada chamada. Rota sem handler responde 404. Devolve as chamadas.
 */
export function mockApi(routes: Record<string, Handler>): ApiCall[] {
  const calls: ApiCall[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input))
      const call: ApiCall = {
        method: init?.method ?? 'GET',
        path: url.pathname,
        query: url.search,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      }
      calls.push(call)
      const handler = routes[`${call.method} ${call.path}`]
      return handler ? handler(call) : jsonResponse(404, { error: 'rota não mockada' })
    }),
  )
  return calls
}

export const users = [userA, userB]

/** Tarefa de exemplo; `patch` sobrescreve campos. */
export function task(patch: Partial<Task>): Task {
  return {
    id: 't1',
    title: 'Lavar a louça',
    expected_duration: 20,
    effort: 'light',
    freq: 'daily',
    interval: 1,
    repeat_from: 'due',
    assignee_mode: 'alternating',
    assignee: 'user-a',
    start_date: '2026-12-15',
    created_by: 'user-a',
    created_at: '2026-12-15T10:00:00-03:00',
    updated_at: '2026-12-15T10:00:00-03:00',
    ...patch,
  }
}
