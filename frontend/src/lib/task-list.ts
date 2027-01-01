// Aba Tarefas: os filtros, a próxima ocorrência e os textos.
import { request } from './api'
import { NO_CATEGORY, type Category } from './categories'
import type { AssigneeMode, RepeatFrom, Task } from './tasks'
import { dayNavLabel, windowEnd } from './today'

export type TaskFilter = {
  /** ids das categorias, com NO_CATEGORY para as sem; vazio = todas */
  categories: string[]
  /** '' = todas */
  repeat: RepeatFrom | ''
  /** '' = todos */
  mode: AssigneeMode | ''
}

export const NO_FILTER: TaskFilter = { categories: [], repeat: '', mode: '' }

/** As que passam nos três filtros. A categoria é a que a linha mostra. */
export function filterTasks(tasks: Task[], f: TaskFilter, categoryOf: (id: string | undefined) => Category | undefined): Task[] {
  return tasks.filter(
    (t) =>
      (f.categories.length === 0 || f.categories.includes(categoryOf(t.category_id)?.id ?? NO_CATEGORY)) &&
      (!f.repeat || t.repeat_from === f.repeat) &&
      (!f.mode || t.assignee_mode === f.mode),
  )
}

/** "8 tarefas da casa"; com filtro, "3 de 8 tarefas". */
export function countLabel(shown: number, total: number, f: TaskFilter): string {
  const tasks = total === 1 ? 'tarefa' : 'tarefas'
  return f.categories.length > 0 || f.repeat || f.mode ? `${shown} de ${total} ${tasks}` : `${total} ${tasks} da casa`
}

/** A próxima ocorrência em aberto (GET /tasks/:id/next), com o dono dela. */
export type NextOcc = {
  /** YYYY-MM-DD */
  due_date: string
  assignee: string
  /** só na "a partir de quando feita": a data seguinte depende de resolver esta */
  overdue: boolean
}

export function fetchNext(taskId: string): Promise<NextOcc> {
  return request<NextOcc>(`/tasks/${encodeURIComponent(taskId)}/next`)
}

/**
 * Em duas linhas: "Próxima ocorrência:" e "sexta, 01/01 · vez de Ana", ou
 * "Atrasada desde" e "segunda, 14/12 · vez de Ana". Depois da janela de
 * projeção, a data leva o ano. Sem o nome (usuários não carregaram), só a data.
 */
export function nextLines(n: NextOcc, today: string, name: string): [string, string] {
  let day = dayNavLabel(n.due_date, today).toLowerCase()
  if (n.due_date > windowEnd(today)) day += `/${n.due_date.slice(0, 4)}`
  return [n.overdue ? 'Atrasada desde' : 'Próxima ocorrência:', name ? `${day} · vez de ${name}` : day]
}
