import type { ReactNode } from 'react'

/** Escolha única em pílula (esforço, repetição, responsável, filtro). */
export default function Segmented<T extends string>({
  options,
  value,
  onChange,
  tight,
}: {
  options: Array<[T, string]>
  value: T
  onChange: (v: T) => void
  tight?: boolean
}): ReactNode {
  return (
    <div className={`segmented${tight ? ' segmented-tight' : ''}`}>
      {options.map(([v, label]) => (
        <button key={v} type="button" aria-pressed={value === v} className="segment" onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  )
}
