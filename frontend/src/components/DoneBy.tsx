import type { User } from '../lib/session'
import { useTone } from '../lib/theme'
import { formatMinutes } from '../lib/today'
import { doerName, initial } from '../lib/user'

/**
 * "Feita por [A] Ana · 30 min" (o avatar só quando pedido). Com `owner` (a
 * linha está no painel de quem fez, e a tarefa era de outra pessoa), soma
 * "· [B] era de Bruno" ou "· [B] era sua".
 */
export default function DoneBy({
  doer,
  me,
  minutes,
  avatar,
  owner,
}: {
  doer?: User
  me: User
  minutes: number
  avatar: boolean
  owner?: User
}) {
  const tone = useTone()
  const who = `${doerName(doer, me)} · ${formatMinutes(minutes)}`
  return (
    <span className="done-detail">
      {/* cada trecho quebra inteiro quando não cabe na linha */}
      <span className="done-part">
        {avatar && doer ? (
          <>
            Feita por <MiniAvatar user={doer} color={tone(doer).solid} /> {who}
          </>
        ) : (
          `Feita por ${who}`
        )}
      </span>
      {owner && (
        <span className="done-part">
          {' · '}
          <MiniAvatar user={owner} color={tone(owner).solid} /> {owner.id === me.id ? 'era sua' : `era de ${owner.name}`}
        </span>
      )}
    </span>
  )
}

function MiniAvatar({ user, color }: { user: User; color: string }) {
  return (
    <span className="done-avatar" style={{ background: color }} aria-hidden="true">
      {initial(user.name)}
    </span>
  )
}
