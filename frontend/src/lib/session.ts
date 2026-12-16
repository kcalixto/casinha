// Sessão em localStorage: o PWA instalado precisa sobreviver a fechar o app.
export type User = {
  id: string
  name: string
  color: string
  color_bg: string
}

export type Session = { token: string; user: User }

const KEY = 'casinha.session'

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as Partial<Session>
    if (typeof s.token !== 'string' || !s.user || typeof s.user.id !== 'string') return null
    return s as Session
  } catch {
    return null
  }
}

export function saveSession(s: Session): void {
  localStorage.setItem(KEY, JSON.stringify(s))
}

export function updateUser(user: User): void {
  const s = loadSession()
  if (s) saveSession({ ...s, user })
}

export function clearSession(): void {
  localStorage.removeItem(KEY)
}
