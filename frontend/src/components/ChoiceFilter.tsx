import Sheet from './Sheet'
import { ChevronIcon } from './icons'
import { useClosable } from '../lib/use-closable'

type Props<T extends string> = {
  /** nome do filtro, no chip e no título da folha */
  name: string
  /** opção que não filtra ("Todas", "Todos") */
  all: string
  options: Array<[T, string]>
  /** '' = não filtra */
  value: T | ''
  onChange: (value: T | '') => void
}

/** Filtro de uma opção só: o chip mostra a que vale e abre a folha; tocar numa já aplica. */
export default function ChoiceFilter<T extends string>({ name, all, options, value, onChange }: Props<T>) {
  const sheet = useClosable<true>()
  const choices: Array<[T | '', string]> = [['', all], ...options]
  const current = options.find(([v]) => v === value)?.[1]
  return (
    <>
      <button
        type="button"
        className="filter-chip"
        aria-haspopup="dialog"
        aria-label={current && `${name}: ${current}`}
        style={current ? { borderColor: 'var(--ink)' } : undefined}
        onClick={() => sheet.open(true)}
      >
        {current ?? name}
        <ChevronIcon size={16} down />
      </button>
      {sheet.value && (
        <Sheet label={name} onClose={sheet.close} closing={sheet.closing}>
          <div className="filter-sheet">
            <h1 className="sheet-title">{name}</h1>
            <div className="choice-options">
              {choices.map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  className="option-card"
                  aria-pressed={v === value}
                  onClick={() => {
                    sheet.close()
                    onChange(v)
                  }}
                >
                  <span className="option-dot" />
                  <span className="option-label">{label}</span>
                </button>
              ))}
            </div>
          </div>
        </Sheet>
      )}
    </>
  )
}
