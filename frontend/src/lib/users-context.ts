import { createContext, useContext } from 'react'
import type { User } from './session'

export type UsersContextValue = {
  /** quem está logado */
  me: User
  /** as duas pessoas (só o logado enquanto carrega) */
  users: User[]
  byId: (id: string) => User | undefined
}

export const UsersContext = createContext<UsersContextValue | null>(null)

function useUsersContext(): UsersContextValue {
  const ctx = useContext(UsersContext)
  if (!ctx) throw new Error('useUsers fora do UsersProvider')
  return ctx
}

export const useMe = () => useUsersContext().me
export const useUsers = () => useUsersContext()
