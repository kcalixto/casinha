import type { CSSProperties, ReactNode } from 'react'

type Props = {
  icon: ReactNode
  tone: CSSProperties
  title: string
  hint?: string
  onClick: () => void
  disabled?: boolean
}

/** Linha das folhas de ações: ícone, título e apoio. */
export default function Acao({ icon, tone, title, hint, onClick, disabled }: Props) {
  return (
    <button type="button" className="acao" onClick={onClick} disabled={disabled}>
      <span className="acao-icon" style={tone}>
        {icon}
      </span>
      <span className="acao-text">
        <span className="acao-title">{title}</span>
        {hint && <span className="acao-hint">{hint}</span>}
      </span>
    </button>
  )
}
