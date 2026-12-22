import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Avatar from '../components/Avatar'
import CategoryTile from '../components/CategoryTile'
import { PlusIcon } from '../components/icons'
import { SkeletonRows } from '../components/Skeleton'
import { listTasks } from '../lib/api'
import { describeTask } from '../lib/recurrence'
import type { Task } from '../lib/tasks'
import { useUsers } from '../lib/users-context'
import { useCategories } from '../lib/categories-context'
import type { Category } from '../lib/categories'

type State = { status: 'loading' } | { status: 'error' } | { status: 'ok'; tasks: Task[] }

/** filtro: '' = todas, NONE = sem categoria, senão o id */
const NONE = '-'

const byTitle = (a: Task, b: Task) => a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' })

// Visual: telas/Tarefas.dc.html
export default function Tarefas() {
  const { byId } = useUsers()
  const categoriesCtx = useCategories()
  const [state, setState] = useState<State>({ status: 'loading' })
  const [filter, setFilter] = useState('')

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
        <CategoryFilter tasks={state.tasks} value={filter} onChange={setFilter} categoryOf={categoriesCtx.byId} />
      )}
      {state.status === 'ok' && state.tasks.length > 0 && (
        <ul className="task-list">
          {visible(state.tasks, filter, categoriesCtx.byId).map((t, i) => {
            const cat = categoriesCtx.byId(t.category_id)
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

type CategoryOf = (id: string | undefined) => Category | undefined

function visible(tasks: Task[], filter: string, categoryOf: CategoryOf): Task[] {
  if (!filter) return tasks
  if (filter === NONE) return tasks.filter((t) => !categoryOf(t.category_id))
  return tasks.filter((t) => t.category_id === filter)
}

/** Todas · as categorias que têm tarefa · Sem categoria (se houver). */
function CategoryFilter({
  tasks,
  value,
  onChange,
  categoryOf,
}: {
  tasks: Task[]
  value: string
  onChange: (v: string) => void
  categoryOf: CategoryOf
}) {
  const used = new Map<string, Category>()
  let withoutCategory = false
  for (const t of tasks) {
    const c = categoryOf(t.category_id)
    if (c) used.set(c.id, c)
    else withoutCategory = true
  }
  if (used.size === 0) return null
  const list = [...used.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }))
  return (
    <div className="category-filter" role="group" aria-label="Filtrar por categoria">
      <button type="button" className="category-chip" aria-pressed={value === ''} onClick={() => onChange('')}>
        Todas
      </button>
      {list.map((c) => (
        <button
          key={c.id}
          type="button"
          className="category-chip"
          aria-pressed={value === c.id}
          style={value === c.id ? { borderColor: c.color, background: `${c.color}1F` } : undefined}
          onClick={() => onChange(c.id)}
        >
          <CategoryTile color={c.color} icon={c.icon} size={24} />
          {c.name}
        </button>
      ))}
      {withoutCategory && (
        <button type="button" className="category-chip" aria-pressed={value === NONE} onClick={() => onChange(NONE)}>
          Sem categoria
        </button>
      )}
    </div>
  )
}
