import Sheet from './Sheet'
import { ClockIcon, UndoIcon } from './icons'

type Props = {
  title: string
  /** "Feita por você · 20 min" */
  detail: string
  closing?: boolean
  busy?: boolean
  /** texto de apoio do Desfazer (a imprevista apaga o registro) */
  undoHint?: string
  onAdjust: () => void
  onUndo: () => void
  onClose: () => void
}

/** Ações de uma ocorrência feita (Home e histórico): ajustar o tempo ou desfazer. */
export default function FeitaAcoesSheet({ title, detail, closing, busy, undoHint, onAdjust, onUndo, onClose }: Props) {
  return (
    <Sheet label={`Ações para ${title}`} onClose={onClose} closing={closing}>
      <div className="acoes-head">
        <h1 className="sheet-title">{title}</h1>
        <p className="acoes-sub">{detail}</p>
      </div>
      <button type="button" className="acao" onClick={onAdjust} disabled={busy}>
        <span className="acao-icon" style={{ background: 'var(--done-bg)', color: 'var(--done)' }}>
          <ClockIcon />
        </span>
        <span className="acao-text">
          <span className="acao-title">Ajustar tempo</span>
          <span className="acao-hint">Troca quanto tempo contou</span>
        </span>
      </button>
      <button type="button" className="acao" onClick={onUndo} disabled={busy}>
        <span className="acao-icon" style={{ background: 'var(--late-bg)', color: 'var(--late-text)' }}>
          <UndoIcon />
        </span>
        <span className="acao-text">
          <span className="acao-title">Desfazer</span>
          <span className="acao-hint">{undoHint ?? 'Volta a ficar pendente e deixa de contar horas'}</span>
        </span>
      </button>
      <button type="button" className="sheet-close" onClick={onClose}>
        Fechar
      </button>
    </Sheet>
  )
}
