import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Sheet from './Sheet'
import { todaySP } from '../lib/history'
import { fetchNext, nextLines, type NextOcc } from '../lib/task-list'
import type { Task } from '../lib/tasks'
import { useUsers } from '../lib/users-context'

type Props = {
  task: Task
  /** o detalhe da linha: "Cozinha · Todo dia · 20 min" */
  detail: string
  closing?: boolean
  onClose: () => void
}

/** Tocar numa tarefa da lista: a próxima ocorrência e o caminho para a edição. */
export default function TarefaSheet({ task, detail, closing, onClose }: Props) {
  const { byId } = useUsers()
  const [next, setNext] = useState<NextOcc | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    fetchNext(task.id)
      .then((n) => alive && setNext(n))
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [task.id])

  const loading = !next && !failed
  const [label, when] = next ? nextLines(next, todaySP(), byId(next.assignee)?.name ?? '') : []
  return (
    <Sheet label={task.title} onClose={onClose} closing={closing}>
      <div className="acoes-head">
        <h1 className="sheet-title">{task.title}</h1>
        <p className="acoes-sub">{detail}</p>
      </div>
      <p className={`task-next${loading ? ' skeleton' : ''}${next?.overdue ? ' late' : ''}`} role="status" aria-label={loading ? 'Carregando' : undefined}>
        {failed && 'Não deu para ver a próxima ocorrência.'}
        {next && (
          <>
            <span className="task-next-label">{label}</span> <span className="task-next-when">{when}</span>
          </>
        )}
      </p>
      <Link to={`/tarefas/${task.id}`} className="btn-primary">
        Editar tarefa
      </Link>
      <button type="button" className="sheet-close" onClick={onClose}>
        Fechar
      </button>
    </Sheet>
  )
}
