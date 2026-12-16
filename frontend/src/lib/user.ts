/** Inicial do avatar, derivada do nome (dado da tabela de usuários). */
export function initial(name: string): string {
  return name.trim().charAt(0).toUpperCase()
}
