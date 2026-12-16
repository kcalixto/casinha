import { useState } from 'react'
import Sheet from './Sheet'
import { MinusIcon, PlusIcon } from './icons'

const MIN = 5
const MAX = 240
const CHIPS = [15, 20, 30, 45, 60]

type Props = {
  title: string
  /** duração média da tarefa (o que já contou) */
  average: number
  onSave: (minutes: number) => void
  /** fecha sem mudar nada */
  onKeep: () => void
  busy?: boolean
}

/** telas/Feita.dc.html: "Quanto tempo levou?" */
export default function FeitaSheet({ title, average, onSave, onKeep, busy }: Props) {
  const [minutes, setMinutes] = useState(Math.min(MAX, Math.max(MIN, average)))
  return (
    <Sheet label="Quanto tempo levou?" onClose={onKeep}>
      <div className="feita">
        <div>
          <h1 className="sheet-title">Quanto tempo levou?</h1>
          <p className="feita-sub">
            {title} · média de {average} min
          </p>
        </div>
        <div className="feita-stepper">
          <button
            type="button"
            className="feita-step"
            aria-label="Menos 5 minutos"
            disabled={minutes <= MIN}
            onClick={() => setMinutes((m) => Math.max(MIN, m - 5))}
          >
            <MinusIcon size={24} />
          </button>
          <div className="feita-value">
            <span data-testid="feita-minutes">{minutes}</span>
            <span className="feita-unit"> min</span>
          </div>
          <button
            type="button"
            className="feita-step"
            aria-label="Mais 5 minutos"
            disabled={minutes >= MAX}
            onClick={() => setMinutes((m) => Math.min(MAX, m + 5))}
          >
            <PlusIcon size={24} />
          </button>
        </div>
        <div className="feita-chips">
          {CHIPS.map((v) => (
            <button
              key={v}
              type="button"
              className="feita-chip"
              aria-label={`${v} min`}
              aria-pressed={v === minutes}
              onClick={() => setMinutes(v)}
            >
              {v}
            </button>
          ))}
        </div>
        <p className="feita-hint">Se não mudar nada, vale a média.</p>
        <div className="feita-actions">
          <button type="button" className="btn-primary" disabled={busy} onClick={() => onSave(minutes)}>
            Salvar {minutes} min
          </button>
          <button type="button" className="link-button feita-keep" onClick={onKeep}>
            Manter a média
          </button>
        </div>
      </div>
    </Sheet>
  )
}
