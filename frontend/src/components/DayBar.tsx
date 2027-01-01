import { useEffect, useRef, useState, type CSSProperties } from 'react'
import Festa, { FESTA_MS } from './Festa'
import { Skeleton } from './Skeleton'
import { HouseSolidIcon } from './icons'
import { useCategories } from '../lib/categories-context'
import { percent } from '../lib/hours'
import { reducedMotion } from '../lib/motion'
import type { User } from '../lib/session'
import { useTone } from '../lib/theme'
import { dayProgress, formatMinutes, type Panel } from '../lib/today'
import { useUsers } from '../lib/users-context'

type Props = {
  /** de quem é o painel aberto */
  owner: User
  panel: Panel
  /** a recarga veio de uma Feita deste painel: só ela comemora o dia completo */
  feita: boolean
}

/**
 * Quanto do dia de hoje já foi feito, em minutos. A casinha do app anda na
 * ponta da barra, e a Feita que a enche tem um efeito (Festa).
 */
export default function DayBar({ owner, panel, feita }: Props) {
  const { me } = useUsers()
  const { byId } = useCategories()
  const { solid } = useTone()(owner)
  const { done, total } = dayProgress(panel)
  const pct = percent(done, total)
  const complete = pct === 100
  /** o que estava na tela: se a porcentagem subiu, a casinha pula */
  const [seen, setSeen] = useState({ pct, feita })
  const [hops, setHops] = useState(0)
  /** o efeito está na tela */
  const [party, setParty] = useState(false)
  if (pct !== seen.pct || feita !== seen.feita) {
    setSeen({ pct, feita })
    if (pct > seen.pct) setHops(hops + 1)
    // outra recarga pode trazer o dia completo antes da que a Feita pediu
    if (!complete) setParty(false)
    else if (feita) setParty(!reducedMotion())
  }
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!party) return
    const id = setTimeout(() => setParty(false), FESTA_MS)
    return () => clearTimeout(id)
  }, [party])

  const day = owner.id === me.id ? 'Seu dia' : `Dia de ${owner.name}`
  if (total === 0) return <div className="home-summary">{`${day}: nada pendente`}</div>
  const title = complete ? `${day} completo!` : day
  const amount = complete ? formatMinutes(total) : `${formatMinutes(done)} de ${formatMinutes(total)}`
  let house = 'day-house'
  if (hops) house += ' hop'
  if (party) house += ' party'
  return (
    <>
      <div
        ref={bar}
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
          <span key={hops} className={house} style={{ color: solid }}>
            <HouseSolidIcon />
          </span>
        </span>
      </div>
      {party && <Festa bar={bar} color={solid} categories={panel.done.map((o) => byId(o.category_id)).filter((c) => c !== undefined)} />}
    </>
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
