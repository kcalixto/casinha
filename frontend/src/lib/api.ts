import { clearSession, loadSession, type Session, type User } from './session'

const BASE = import.meta.env.VITE_API_URL

/** status 0 = sem resposta (rede). */
export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body) headers.set('Content-Type', 'application/json')
  const session = loadSession()
  if (session) headers.set('Authorization', `Bearer ${session.token}`)

  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, { ...init, headers })
  } catch {
    throw new ApiError(0, 'sem conexão')
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    // token recusado: a sessão local não vale mais
    if (res.status === 401 && session) clearSession()
    throw new ApiError(res.status, body?.error ?? res.statusText)
  }
  return body as T
}

export function login(password: string): Promise<Session> {
  return request<Session>('/auth/login', { method: 'POST', body: JSON.stringify({ password }) })
}

export async function fetchMe(): Promise<User> {
  const { user } = await request<{ user: User }>('/me')
  return user
}
