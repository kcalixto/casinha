import type { User } from '../lib/session'
import { initial } from '../lib/user'

/** Círculo com a inicial na cor da pessoa (cores vêm da tabela de usuários). */
export default function Avatar({ user, size = 44 }: { user?: User; size?: number }) {
  return (
    <span
      className="avatar"
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.42),
        background: user?.color ?? '#B8B3C6',
        color: '#FFFFFF',
      }}
    >
      {user ? initial(user.name) : ''}
    </span>
  )
}
