import Acao from './Acao'
import Sheet from './Sheet'
import { ClockIcon, TrashIcon, UndoIcon } from './icons'

type Props = {
  title: string
  /** "Feita por você · 20 min" */
  detail: string
  closing?: boolean
  busy?: boolean
  onAdjust: () => void
  onUndo: () => void
  /** só na imprevista */
  onDelete?: () => void
  onClose: () => void
}

/** Ações de uma ocorrência feita (Hoje e Histórico): ajustar o tempo, desfazer ou, na imprevista, excluir. */
export default function FeitaAcoesSheet({ title, detail, closing, busy, onAdjust, onUndo, onDelete, onClose }: Props) {
  return (
    <Sheet label={`Ações para ${title}`} onClose={onClose} closing={closing}>
      <div className="acoes-head">
        <h1 className="sheet-title">{title}</h1>
        <p className="acoes-sub">{detail}</p>
      </div>
      <Acao
        icon={<ClockIcon />}
        tone={{ background: 'var(--done-bg)', color: 'var(--done)' }}
        title="Ajustar tempo"
        hint="Troca quanto tempo contou"
        onClick={onAdjust}
        disabled={busy}
      />
      <Acao
        icon={<UndoIcon />}
        tone={{ background: 'var(--late-bg)', color: 'var(--late-text)' }}
        title="Desfazer"
        hint="Volta a ficar pendente e deixa de contar horas"
        onClick={onUndo}
        disabled={busy}
      />
      {onDelete && (
        <Acao
          icon={<TrashIcon />}
          tone={{ background: 'var(--bg)', color: 'var(--text)' }}
          title="Excluir imprevista"
          hint="Apaga de vez"
          onClick={onDelete}
          disabled={busy}
        />
      )}
      <button type="button" className="sheet-close" onClick={onClose}>
        Fechar
      </button>
    </Sheet>
  )
}
