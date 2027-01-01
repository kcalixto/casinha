import { vi } from 'vitest'
import type { Category } from './lib/categories'
import type { Entry } from './lib/hours'
import type { User } from './lib/session'
import type { Task } from './lib/tasks'
import type { Occ } from './lib/today'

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
export type Handler = (call: ApiCall) => Response | Promise<Response>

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

/** resposta que só chega quando o teste manda */
export function deferred() {
  let send!: (r: Response) => void
  const response = new Promise<Response>((r) => (send = r))
  return { response, send }
}

export const users = [userA, userB]

export const catKitchen: Category = {
  id: 'c1', name: 'Cozinha', color: '#2F9E6E', icon: 'chef-hat',
  created_at: '2026-12-15T10:00:00-03:00', updated_at: '2026-12-15T10:00:00-03:00',
}
export const catLaundry: Category = {
  id: 'c2', name: 'Lavanderia', color: '#2FA6B8', icon: 'washing-machine',
  created_at: '2026-12-15T10:00:00-03:00', updated_at: '2026-12-15T10:00:00-03:00',
}
export const categories = [catKitchen, catLaundry]

/** Dezembro de 2026 visto em 16/12: o exemplo da spec 07 (horas). */
export const decemberEntries: Entry[] = [
  { user: 'user-a', task_id: 't1', title: 'Lavar a louça', category_id: 'c1', minutes: 200, count: 10, forecast_minutes: 100, forecast_count: 5 },
  { user: 'user-a', task_id: 't2', title: 'Estender a roupa', category_id: 'c2', minutes: 90, count: 3, forecast_minutes: 30, forecast_count: 1 },
  { user: 'user-b', task_id: 't1', title: 'Lavar a louça', category_id: 'c1', minutes: 100, count: 5, forecast_minutes: 20, forecast_count: 1 },
  { user: 'user-b', task_id: 't2', title: 'Estender a roupa', category_id: 'c2', minutes: 0, count: 0, forecast_minutes: 60, forecast_count: 2 },
  { user: 'user-b', task_id: 'unplanned:u1', title: 'Lavar o tapete', category_id: 'c2', unplanned: true, minutes: 40, count: 1 },
]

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

/** Ocorrência de exemplo, pendente hoje (15/12/2026); `patch` sobrescreve campos. */
export function occ(patch: Partial<Occ>): Occ {
  return {
    task_id: 't2',
    due_date: '2026-12-15',
    title: 'Louça',
    expected_duration: 20,
    effort: 'light',
    assignee_mode: 'alternating',
    assignee: 'user-a',
    status: 'pending',
    overdue: false,
    ...patch,
  }
}

/** O dia 15/12/2026 dos dois: o exemplo da Home e da spec 08 (barra do dia). */
export const todayOccs: Occ[] = [
  occ({ task_id: 't1', title: 'Regar as plantas', due_date: '2026-12-13', overdue: true, expected_duration: 10, assignee_mode: 'fixed' }),
  occ({ task_id: 't1', title: 'Regar as plantas', due_date: '2026-12-14', overdue: true, expected_duration: 10, assignee_mode: 'fixed' }),
  occ({}),
  occ({ task_id: 't3', title: 'Fazer o café', status: 'done', done_by: 'user-a', duration: 10 }),
  occ({ task_id: 't4', title: 'Limpar o banheiro', assignee: 'user-b', assignee_mode: 'fixed', effort: 'heavy', expected_duration: 45 }),
  occ({ task_id: 't5', title: 'Aspirar a sala', assignee: 'user-b', status: 'done', done_by: 'user-a', duration: 30 }),
]

// ── Navegador simulado (plataforma, standalone, push) ──

const navigatorOverrides = new Set<string>()

/** Define uma propriedade do navigator só neste teste (test-setup desfaz). */
export function setNavigator(prop: string, value: unknown) {
  Object.defineProperty(navigator, prop, { value, configurable: true, writable: true })
  navigatorOverrides.add(prop)
}

export function restoreNavigator() {
  for (const prop of navigatorOverrides) delete (navigator as unknown as Record<string, unknown>)[prop]
  navigatorOverrides.clear()
}

export const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
}

/** iPad se apresenta como Mac: só o toque diferencia. */
export function setPlatform(kind: keyof typeof UA) {
  setNavigator('userAgent', UA[kind])
  setNavigator('maxTouchPoints', 5)
}

/** Simula o app aberto pelo ícone (display-mode: standalone). */
export function setStandalone(on: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((q: string) => ({ matches: on && q === '(display-mode: standalone)', media: q, addEventListener() {}, removeEventListener() {} })),
  )
}

export type FakeSubscription = { endpoint: string; toJSON: () => unknown; unsubscribe: ReturnType<typeof vi.fn> }

export function fakeSubscription(endpoint = 'https://push.test/abc'): FakeSubscription {
  return {
    endpoint,
    toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh: 'p256', auth: 'aut' } }),
    unsubscribe: vi.fn(() => Promise.resolve(true)),
  }
}

/**
 * Notification + PushManager + navigator.serviceWorker simulados.
 * `subscription` é a inscrição atual (null = nenhuma); `answer` é o que o
 * pedido de permissão devolve.
 */
export function fakePush({
  permission = 'default',
  answer = 'granted',
  subscription = null,
}: { permission?: NotificationPermission; answer?: NotificationPermission; subscription?: FakeSubscription | null } = {}) {
  const notification = {
    permission,
    requestPermission: vi.fn(async () => {
      notification.permission = answer
      return answer
    }),
  }
  const created = fakeSubscription('https://push.test/nova')
  const pushManager = {
    // depois do unsubscribe, a inscrição deixa de existir
    getSubscription: vi.fn(async () => (subscription && !subscription.unsubscribe.mock.calls.length ? subscription : null)),
    subscribe: vi.fn(async () => {
      subscription = created
      return created
    }),
  }
  const registration = { pushManager }
  vi.stubGlobal('Notification', notification)
  vi.stubGlobal('PushManager', function PushManager() {})
  setNavigator('serviceWorker', {
    ready: Promise.resolve(registration),
    getRegistration: vi.fn(async () => registration),
    register: vi.fn(async () => registration),
  })
  return { notification, pushManager, created }
}
