import Acao from './Acao'
import Sheet from './Sheet'
import { CheckIcon, DocIcon, SwapIcon, TrashIcon } from './icons'
import type { User } from '../lib/session'
import { useTone } from '../lib/theme'
import { actionsOf, detailLabel, formatMinutes, type Occ } from '../lib/today'

type Props = {
  occ: Occ
  me: User
  byId: (id: string) => User | undefined
  /** quem recebe se passar (a outra pessoa em relação ao dono da linha) */
  target?: User
  busy?: boolean
  closing?: boolean
  onDone: () => void
  onDelegate: () => void
  onSkip: () => void
  onDelete: () => void
  onEdit: () => void
  onClose: () => void
}

/** telas/Acoes.dc.html: ações de uma ocorrência (tocar na linha). */
export default function AcoesSheet({ occ, me, byId, target, busy, closing, onDone, onDelegate, onSkip, onDelete, onEdit, onClose }: Props) {
  const tone = useTone()
  const owner = byId(occ.assignee)
  const alternating = occ.assignee_mode === 'alternating'
  const sub = detailLabel(occ, byId) + (alternating && owner ? `, vez de ${owner.name}` : '')
  const targetName = target ? (target.id === me.id ? 'você' : target.name) : 'a outra pessoa'
  const delegateHint =
    alternating && occ.assignee === me.id ? 'Só esta vez. Na próxima, a vez volta para você.' : 'Só esta vez.'
  const minutes = formatMinutes(occ.expected_duration)
  const soft = { background: 'var(--bg)', color: 'var(--text)' }
  const allowed = actionsOf(occ)

  return (
    <Sheet label={`Ações para ${occ.title}`} onClose={onClose} closing={closing}>
      <div className="acoes-head">
        <h1 className="sheet-title">{occ.title}</h1>
        <p className="acoes-sub">{sub}</p>
      </div>
      {allowed.includes('complete') && (
        <Acao
          icon={<CheckIcon width={2.4} />}
          tone={{ background: 'var(--done-bg)', color: 'var(--done)' }}
          title="Feita"
          hint={occ.unplanned ? `Conta ${minutes}` : `Conta ${minutes}, a média`}
          onClick={onDone}
          disabled={busy}
        />
      )}
      {allowed.includes('delegate') && (
        <Acao
          icon={<SwapIcon />}
          tone={target ? { background: tone(target).bg, color: tone(target).fg } : { background: 'var(--bg)', color: 'var(--text)' }}
          title={`Passar para ${targetName}`}
          hint={occ.unplanned ? undefined : delegateHint}
          onClick={onDelegate}
          disabled={busy}
        />
      )}
      {allowed.includes('skip') && (
        <Acao
          icon={<TrashIcon />}
          tone={soft}
          title="Pular esta vez"
          hint="Apaga só esta vez. Não conta horas; as próximas seguem."
          onClick={onSkip}
          disabled={busy}
        />
      )}
      {allowed.includes('delete') && (
        <Acao icon={<TrashIcon />} tone={soft} title="Excluir imprevista" hint="Apaga de vez" onClick={onDelete} disabled={busy} />
      )}
      {!occ.unplanned && (
        <Acao icon={<DocIcon />} tone={soft} title="Ver e editar tarefa" hint="Duração, frequência, responsável" onClick={onEdit} />
      )}
      <button type="button" className="sheet-close" onClick={onClose}>
        Fechar
      </button>
    </Sheet>
  )
}
