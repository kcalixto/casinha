// Espelha internal/tasks do backend (atributos em snake_case).
export type Effort = 'light' | 'medium' | 'heavy'
export type Freq = 'daily' | 'weekly' | 'monthly' | 'yearly'
export type RepeatFrom = 'due' | 'completion'
export type AssigneeMode = 'fixed' | 'alternating'

export type TaskInput = {
  title: string
  /** minutos, 1–120 */
  expected_duration: number
  effort: Effort
  freq: Freq
  interval: number
  repeat_from: RepeatFrom
  /** 0 = domingo; só semanal pela data prevista */
  weekdays?: number[]
  /** mensal e anual pela data prevista */
  month_day?: number
  /** 1–12, só anual pela data prevista */
  month?: number
  assignee_mode: AssigneeMode
  /** pessoa fixa, ou de quem é a vez na alternada */
  assignee: string
  /** obrigatória ao salvar; tarefa antiga pode não ter */
  category_id?: string
}

export type Task = TaskInput & {
  id: string
  start_date: string
  created_by: string
  created_at: string
  updated_at: string
}

export const MAX_DURATION = 120

export const EFFORTS: Array<[Effort, string]> = [
  ['light', 'Leve'],
  ['medium', 'Médio'],
  ['heavy', 'Pesado'],
]
/** "Quem faz": no cadastro e no filtro Tipo da aba Tarefas */
export const ASSIGNEE_MODES: Array<[AssigneeMode, string]> = [
  ['fixed', 'Fixa'],
  ['alternating', 'Alternada'],
]
export const MAX_INTERVAL = 99
