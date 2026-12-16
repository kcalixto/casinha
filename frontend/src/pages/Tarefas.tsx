import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Avatar from '../components/Avatar'
import { PlusIcon } from '../components/icons'
import { SkeletonRows } from '../components/Skeleton'
import { listTasks } from '../lib/api'
import { describeTask } from '../lib/recurrence'
import type { Task } from '../lib/tasks'
import { useUsers } from '../lib/users-context'

type State = { status: 'loading' } | { status: 'error' } | { status: 'ok'; tasks: Task[] }

const byTitle = (a: Task, b: Task) => a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' })

// Visual: telas/Tarefas.dc.html
export default function Tarefas() {
  const { byId } = useUsers()
  const [state, setState] = useState<State>({ status: 'loading' })

  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    listTasks()
      .then((tasks) => alive && setState({ status: 'ok', tasks: [...tasks].sort(byTitle) }))
      .catch(() => alive && setState({ status: 'error' }))
    return () => {
      alive = false
    }
  }, [attempt])

  function retry() {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }

  return (
    <main className="page page-enter">
      <header className="page-header">
        <h1 className="title">Tarefas</h1>
        {state.status === 'ok' && state.tasks.length > 0 && (
          <p className="page-subtitle">
            {state.tasks.length} {state.tasks.length === 1 ? 'tarefa' : 'tarefas'} da casa
          </p>
        )}
      </header>

      {state.status === 'loading' && (
        <div className="task-list skeleton-list">
          <SkeletonRows count={5} />
        </div>
      )}
      {state.status === 'error' && (
        <div className="page-note">
          <p>Não deu para carregar as tarefas.</p>
          <button type="button" className="link-button" onClick={retry}>
            Tentar de novo
          </button>
        </div>
      )}
      {state.status === 'ok' && state.tasks.length === 0 && <p className="page-note">Nenhuma tarefa ainda.</p>}
      {state.status === 'ok' && state.tasks.length > 0 && (
        <ul className="task-list">
          {state.tasks.map((t, i) => (
            <li key={t.id} className="row-enter" style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}>
              <Link to={`/tarefas/${t.id}`} className="task-row">
                <span className="task-row-text">
                  <span className="task-row-title">{t.title}</span>
                  <span className="task-row-meta">{describeTask(t)}</span>
                </span>
                <span className="task-row-owner">
                  {t.assignee_mode === 'alternating' && <span className="task-row-turn">vez</span>}
                  <Avatar user={byId(t.assignee)} size={30} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Link to="/tarefas/nova" className="fab">
        <PlusIcon />
        Nova tarefa
      </Link>
    </main>
  )
}
