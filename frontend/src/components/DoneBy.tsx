import type { User } from '../lib/session'
import { useTone } from '../lib/theme'
import { formatMinutes } from '../lib/today'
import { doerName, initial } from '../lib/user'

/** "Feita por [A] Ana · 30 min" (o avatar só quando pedido). */
export default function DoneBy({ doer, me, minutes, avatar }: { doer?: User; me: User; minutes: number; avatar: boolean }) {
  const tone = useTone()
  return (
    <div className="done-detail">
      Feita por{' '}
      {avatar && doer && (
        <span className="done-avatar" style={{ background: tone(doer).solid }} aria-hidden="true">
          {initial(doer.name)}
        </span>
      )}{' '}
      {doerName(doer, me)} · {formatMinutes(minutes)}
    </div>
  )
}
