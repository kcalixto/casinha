import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Avatar from '../components/Avatar'
import CategoryFilter from '../components/CategoryFilter'
import CategoryTile from '../components/CategoryTile'
import ChoiceFilter from '../components/ChoiceFilter'
import { PlusIcon } from '../components/icons'
import { SkeletonRows } from '../components/Skeleton'
import { listTasks } from '../lib/api'
import { describeTask } from '../lib/recurrence'
import { NO_FILTER, countLabel, filterTasks, type TaskFilter } from '../lib/task-list'
import type { AssigneeMode, RepeatFrom, Task } from '../lib/tasks'
import { useUsers } from '../lib/users-context'
import { useCategories } from '../lib/categories-context'

type State = { status: 'loading' } | { status: 'error' } | { status: 'ok'; tasks: Task[] }

const REPEATS: Array<[RepeatFrom, string]> = [
  ['due', 'Data prevista'],
  ['completion', 'A partir de quando feita'],
]
const MODES: Array<[AssigneeMode, string]> = [
  ['fixed', 'Fixa'],
  ['alternating', 'Alternada'],
]

const byTitle = (a: Task, b: Task) => a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' })

// Visual: telas/Tarefas.dc.html
export default function Tarefas() {
  const { byId } = useUsers()
  const { byId: categoryOf } = useCategories()
  const [state, setState] = useState<State>({ status: 'loading' })
  const [filter, setFilter] = useState(NO_FILTER)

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

  const set = (patch: Partial<TaskFilter>) => setFilter((f) => ({ ...f, ...patch }))
  const tasks = state.status === 'ok' ? state.tasks : []
  const shown = filterTasks(tasks, filter, categoryOf)

  return (
    <main className="page page-enter">
      <header className="page-header">
        <h1 className="title">Tarefas</h1>
        {tasks.length > 0 && (
          <p className="page-subtitle" role="status">
            {countLabel(shown.length, tasks.length, filter)}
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
      {state.status === 'ok' && tasks.length === 0 && <p className="page-note">Nenhuma tarefa ainda.</p>}
      {tasks.length > 0 && (
        <div className="filter-chips">
          <CategoryFilter value={filter.categories} onChange={(categories) => set({ categories })} />
          <ChoiceFilter name="Repetição" all="Todas" options={REPEATS} value={filter.repeat} onChange={(repeat) => set({ repeat })} />
          <ChoiceFilter name="Tipo" all="Todos" options={MODES} value={filter.mode} onChange={(mode) => set({ mode })} />
        </div>
      )}
      {tasks.length > 0 && shown.length === 0 && (
        <div className="page-note">
          <p>Nenhuma tarefa com esses filtros.</p>
          <button type="button" className="link-button" onClick={() => setFilter(NO_FILTER)}>
            Limpar filtros
          </button>
        </div>
      )}
      {shown.length > 0 && (
        <ul className="task-list">
          {shown.map((t, i) => {
            const cat = categoryOf(t.category_id)
            return (
              <li key={t.id} className="row-enter" style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}>
                <Link to={`/tarefas/${t.id}`} className="task-row">
                  {cat && <CategoryTile color={cat.color} icon={cat.icon} size={40} />}
                  <span className="task-row-text">
                    <span className="task-row-title">{t.title}</span>
                    <span className="task-row-meta">{cat ? `${cat.name} · ${describeTask(t)}` : describeTask(t)}</span>
                  </span>
                  <span className="task-row-owner">
                    {t.assignee_mode === 'alternating' && <span className="task-row-turn">vez</span>}
                    <Avatar user={byId(t.assignee)} size={30} />
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      <Link to="/tarefas/nova" className="fab">
        <PlusIcon />
        Nova tarefa
      </Link>
    </main>
  )
}
