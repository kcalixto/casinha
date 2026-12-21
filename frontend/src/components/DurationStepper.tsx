import { MinusIcon, PlusIcon } from './icons'

const STEP = 5

/** Minutos de 1 a `max` (texto livre ou ±5). Inválido no campo: o ±5 parte de `fallback`. */
export function parseMinutes(s: string, max: number): number | null {
  if (!/^\d+$/.test(s)) return null
  const n = Number(s)
  return n >= 1 && n <= max ? n : null
}

/** Stepper de duração (−5 · campo em minutos · +5), do cadastro de tarefa e da imprevista. */
export default function DurationStepper({
  value,
  onChange,
  max,
  label,
  invalid,
  fallback = 20,
}: {
  value: string
  onChange: (v: string) => void
  max: number
  /** aria-label do campo */
  label: string
  invalid?: boolean
  fallback?: number
}) {
  function step(delta: number) {
    const cur = parseMinutes(value, max) ?? fallback
    onChange(String(Math.min(max, Math.max(STEP, cur + delta))))
  }
  return (
    <div className="stepper">
      <button type="button" className="stepper-button" aria-label="Menos 5 minutos" onClick={() => step(-STEP)}>
        <MinusIcon />
      </button>
      <div className="stepper-value">
        <input
          className="stepper-input"
          inputMode="numeric"
          maxLength={3}
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
          onFocus={(e) => e.target.select()}
          aria-invalid={invalid ? true : undefined}
        />
        <span className="stepper-unit"> min</span>
      </div>
      <button type="button" className="stepper-button" aria-label="Mais 5 minutos" onClick={() => step(STEP)}>
        <PlusIcon />
      </button>
    </div>
  )
}
