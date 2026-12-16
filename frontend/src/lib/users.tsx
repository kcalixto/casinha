import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { listUsers } from './api'
import type { User } from './session'
import { UsersContext, type UsersContextValue } from './users-context'

/**
 * Nome e cor das duas pessoas vêm de GET /users (nunca do código).
 * `initialUsers` pula a busca (testes).
 */
export function UsersProvider({ me, initialUsers, children }: { me: User; initialUsers?: User[]; children: ReactNode }) {
  const [users, setUsers] = useState<User[]>(initialUsers ?? [])

  useEffect(() => {
    if (initialUsers) return
    let alive = true
    listUsers()
      .then((us) => alive && setUsers(us))
      .catch(() => {}) // sem a lista, a tela mostra só o que tem; 401 já limpa a sessão
    return () => {
      alive = false
    }
  }, [initialUsers])

  const value = useMemo<UsersContextValue>(() => {
    // o logado sempre tem a versão mais nova (vinda do /me)
    const all = users.length ? users.map((u) => (u.id === me.id ? me : u)) : [me]
    return { me, users: all, byId: (id) => all.find((u) => u.id === id) }
  }, [me, users])

  return <UsersContext.Provider value={value}>{children}</UsersContext.Provider>
}
