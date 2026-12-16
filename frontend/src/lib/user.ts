import type { User } from './session'

/** Inicial do avatar, derivada do nome (dado da tabela de usuários). */
export function initial(name: string): string {
  return name.trim().charAt(0).toUpperCase()
}

/** "você" se quem fez é quem está logado; senão o nome. */
export function doerName(doer: User | undefined, me: User): string {
  return doer?.id === me.id ? 'você' : (doer?.name ?? 'alguém')
}
