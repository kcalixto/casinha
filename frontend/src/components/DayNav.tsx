import { ChevronIcon } from './icons'

type Props = {
  label: string
  /** sem handler, a seta fica desabilitada (Hoje / fim da janela) */
  onPrev?: () => void
  onNext?: () => void
  /** volta para hoje; sem handler (já em Hoje), o rótulo fica desabilitado */
  onToday?: () => void
}

/** Pílula `‹ rótulo ›` da Hoje: anda de hoje até o fim da janela; o rótulo volta para hoje. */
export default function DayNav({ label, onPrev, onNext, onToday }: Props) {
  return (
    <nav className="day-nav" aria-label="Trocar de dia">
      <button type="button" className="day-nav-arrow" aria-label="Dia anterior" disabled={!onPrev} onClick={onPrev}>
        <ChevronIcon left />
      </button>
      <button
        type="button"
        className="day-nav-label"
        aria-label={onToday && `${label}, voltar para hoje`}
        disabled={!onToday}
        onClick={onToday}
      >
        {label}
      </button>
      <button type="button" className="day-nav-arrow" aria-label="Próximo dia" disabled={!onNext} onClick={onNext}>
        <ChevronIcon />
      </button>
    </nav>
  )
}
