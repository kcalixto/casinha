import type { User } from '../lib/session'
import { useTone } from '../lib/theme'
import { initial } from '../lib/user'

/** Círculo com a inicial na cor da pessoa (cores vêm da tabela de usuários). */
export default function Avatar({ user, size = 44 }: { user?: User; size?: number }) {
  const tone = useTone()
  return (
    <span
      className="avatar"
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.42),
        background: user ? tone(user).solid : 'var(--line-strong)',
        color: '#FFFFFF',
      }}
    >
      {user ? initial(user.name) : ''}
    </span>
  )
}
