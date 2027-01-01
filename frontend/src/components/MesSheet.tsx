import { useState } from 'react'
import Sheet from './Sheet'
import { ChevronIcon } from './icons'
import { MONTH_NAMES, capitalize } from '../lib/recurrence'

type Props = {
  /** o mês da tela, YYYY-MM */
  value: string
  /** o último que dá para escolher */
  last: string
  closing?: boolean
  onPick: (month: string) => void
  onClose: () => void
}

/** Os 12 meses de um ano, para ir direto a um deles. */
export default function MesSheet({ value, last, closing, onPick, onClose }: Props) {
  const [year, setYear] = useState(Number(value.slice(0, 4)))
  return (
    <Sheet label="Escolher o mês" onClose={onClose} closing={closing}>
      <div className="filter-sheet">
        <h1 className="sheet-title">Escolher o mês</h1>
        <div className="month-year">
          <button type="button" className="hours-arrow" aria-label="Ano anterior" onClick={() => setYear(year - 1)}>
            <ChevronIcon left />
          </button>
          <span role="status">{year}</span>
          <button type="button" className="hours-arrow" aria-label="Próximo ano" disabled={`${year + 1}` > last} onClick={() => setYear(year + 1)}>
            <ChevronIcon />
          </button>
        </div>
        <div className="month-grid">
          {MONTH_NAMES.map((name, i) => {
            const month = `${year}-${String(i + 1).padStart(2, '0')}`
            return (
              <button key={name} type="button" className="feita-chip" aria-pressed={month === value} disabled={month > last} onClick={() => onPick(month)}>
                {capitalize(name)}
              </button>
            )
          })}
        </div>
      </div>
    </Sheet>
  )
}
