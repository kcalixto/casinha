import { ChevronIcon } from './icons'

type Props = {
  label: string
  /** sem handler, a seta fica desabilitada (Hoje / fim da janela) */
  onPrev?: () => void
  onNext?: () => void
}

/** Pílula `‹ rótulo ›` da Hoje: anda de hoje até o fim da janela. */
export default function DayNav({ label, onPrev, onNext }: Props) {
  return (
    <nav className="day-nav" aria-label="Trocar de dia">
      <button type="button" className="day-nav-arrow" aria-label="Dia anterior" disabled={!onPrev} onClick={onPrev}>
        <ChevronIcon left />
      </button>
      <span className="day-nav-label">{label}</span>
      <button type="button" className="day-nav-arrow" aria-label="Próximo dia" disabled={!onNext} onClick={onNext}>
        <ChevronIcon />
      </button>
    </nav>
  )
}
