import { useState, type CSSProperties } from 'react'
import { Skeleton } from './Skeleton'
import { HouseSolidIcon } from './icons'
import { percent } from '../lib/hours'
import type { User } from '../lib/session'
import { useTone } from '../lib/theme'
import { dayProgress, formatMinutes, type Panel } from '../lib/today'
import { useUsers } from '../lib/users-context'

type Props = {
  /** de quem é o painel aberto */
  owner: User
  panel: Panel
}

/** Quanto do dia de hoje já foi feito, em minutos. A casinha do app anda na ponta da barra. */
export default function DayBar({ owner, panel }: Props) {
  const { me } = useUsers()
  const { solid } = useTone()(owner)
  const { done, total } = dayProgress(panel)
  const pct = percent(done, total)
  /** a porcentagem que estava na tela: se subiu, a casinha pula */
  const [seen, setSeen] = useState(pct)
  const [hops, setHops] = useState(0)
  if (pct !== seen) {
    setSeen(pct)
    if (pct > seen) setHops(hops + 1)
  }

  const day = owner.id === me.id ? 'Seu dia' : `Dia de ${owner.name}`
  if (total === 0) return <div className="home-summary">{`${day}: nada pendente`}</div>
  const complete = pct === 100
  const title = complete ? `${day} completo!` : day
  const amount = complete ? formatMinutes(total) : `${formatMinutes(done)} de ${formatMinutes(total)}`
  return (
    <div
      className="day-bar"
      role="progressbar"
      aria-label={title}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={amount}
      style={{ '--p': pct / 100 } as CSSProperties}
    >
      <div className="day-bar-text">
        <span>{title}</span>
        <span className="day-bar-amount">{amount}</span>
      </div>
      <div className="day-bar-track">
        <span className="day-bar-fill" style={{ background: solid }} />
      </div>
      <span className="day-bar-tip">
        {/* chave nova a cada avanço: a animação do pulo recomeça */}
        <span key={hops} className={hops ? 'day-house hop' : 'day-house'} style={{ color: solid }}>
          <HouseSolidIcon />
        </span>
      </span>
    </div>
  )
}

/** O lugar da barra enquanto o dia carrega: a mesma altura, com o trilho vazio. */
export function DayBarSkeleton() {
  return (
    <div className="day-bar" aria-hidden="true">
      <div className="day-bar-text">
        <span>
          <Skeleton width={110} height={13} />
        </span>
      </div>
      <div className="day-bar-track" />
    </div>
  )
}
