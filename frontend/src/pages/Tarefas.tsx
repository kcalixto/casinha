import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Avatar from '../components/Avatar'
import CategoryFilter from '../components/CategoryFilter'
import CategoryTile from '../components/CategoryTile'
import ChoiceFilter from '../components/ChoiceFilter'
import { PlusIcon } from '../components/icons'
import { SkeletonRows } from '../components/Skeleton'
import TarefaSheet from '../components/TarefaSheet'
import { listTasks } from '../lib/api'
import { describeTask } from '../lib/recurrence'
import { NO_FILTER, countLabel, filterTasks, type TaskFilter } from '../lib/task-list'
import { ASSIGNEE_MODES, type RepeatFrom, type Task } from '../lib/tasks'
import { useClosable } from '../lib/use-closable'
import { useUsers } from '../lib/users-context'
import { useCategories } from '../lib/categories-context'

type State = { status: 'loading' } | { status: 'error' } | { status: 'ok'; tasks: Task[] }

const REPEATS: Array<[RepeatFrom, string]> = [
  ['due', 'Data prevista'],
  ['completion', 'A partir de quando feita'],
]

const byTitle = (a: Task, b: Task) => a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' })

// Visual: telas/Tarefas.dc.html
export default function Tarefas() {
  const { byId } = useUsers()
  const { byId: categoryOf } = useCategories()
  const [state, setState] = useState<State>({ status: 'loading' })
  const [filter, setFilter] = useState(NO_FILTER)
  const filters = useRef<HTMLDivElement>(null)
  const sheet = useClosable<Task>()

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
  function clearFilters() {
    setFilter(NO_FILTER)
    filters.current?.querySelector('button')?.focus() // o botão tocado some com o aviso
  }
  const tasks = state.status === 'ok' ? state.tasks : []
  const shown = filterTasks(tasks, filter, categoryOf)
  const detailOf = (t: Task) => [categoryOf(t.category_id)?.name, describeTask(t)].filter(Boolean).join(' · ')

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
        <div className="filter-chips" ref={filters}>
          <CategoryFilter value={filter.categories} onChange={(categories) => set({ categories })} />
          <ChoiceFilter name="Repetição" all="Todas" options={REPEATS} value={filter.repeat} onChange={(repeat) => set({ repeat })} />
          <ChoiceFilter name="Tipo" all="Todos" options={ASSIGNEE_MODES} value={filter.mode} onChange={(mode) => set({ mode })} />
        </div>
      )}
      {tasks.length > 0 && shown.length === 0 && (
        <div className="page-note">
          <p>Nenhuma tarefa com esses filtros.</p>
          <button type="button" className="link-button" onClick={clearFilters}>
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
                <button type="button" className="task-row" aria-haspopup="dialog" onClick={() => sheet.open(t)}>
                  {cat && <CategoryTile color={cat.color} icon={cat.icon} size={40} />}
                  <span className="task-row-text">
                    <span className="task-row-title">{t.title}</span>
                    <span className="task-row-meta">{detailOf(t)}</span>
                  </span>
                  <span className="task-row-owner">
                    {t.assignee_mode === 'alternating' && <span className="task-row-turn">vez</span>}
                    <Avatar user={byId(t.assignee)} size={30} />
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <Link to="/tarefas/nova" className="fab">
        <PlusIcon />
        Nova tarefa
      </Link>

      {sheet.value && (
        <TarefaSheet key={sheet.value.id} task={sheet.value} detail={detailOf(sheet.value)} closing={sheet.closing} onClose={sheet.close} />
      )}
    </main>
  )
}
