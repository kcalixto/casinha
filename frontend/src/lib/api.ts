import { clearSession, loadSession, type Session, type User } from './session'
import type { Task, TaskInput } from './tasks'

const BASE = import.meta.env.VITE_API_URL

/** status 0 = sem resposta (rede). */
export class ApiError extends Error {
  readonly status: number
  /** erros por campo (400 de validação) */
  readonly fields: Record<string, string>
  constructor(status: number, message: string, fields: Record<string, string> = {}) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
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
  const body = res.status === 204 ? {} : await res.json().catch(() => ({}))
  if (!res.ok) {
    // token recusado: a sessão local não vale mais
    if (res.status === 401 && session) clearSession()
    throw new ApiError(res.status, body?.error ?? res.statusText, body?.fields)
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

export async function listUsers(): Promise<User[]> {
  const { users } = await request<{ users: User[] }>('/users')
  return users
}

export async function listTasks(): Promise<Task[]> {
  const { tasks } = await request<{ tasks: Task[] }>('/tasks')
  return tasks
}

export async function getTask(id: string): Promise<Task> {
  const { task } = await request<{ task: Task }>(`/tasks/${encodeURIComponent(id)}`)
  return task
}

export async function createTask(input: TaskInput): Promise<Task> {
  const { task } = await request<{ task: Task }>('/tasks', { method: 'POST', body: JSON.stringify(input) })
  return task
}

export async function updateTask(id: string, input: TaskInput): Promise<Task> {
  const { task } = await request<{ task: Task }>(`/tasks/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
  return task
}

/** Exclusão virtual no back (deleted_at). */
export async function deleteTask(id: string): Promise<void> {
  await request(`/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
