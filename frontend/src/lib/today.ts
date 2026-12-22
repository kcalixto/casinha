// Aba Hoje: espelho do GET /today e das ações de ocorrência, mais os textos.
import { request } from './api'
import { DAY_NAMES, MONTH_NAMES } from './recurrence'
import type { User } from './session'
import type { AssigneeMode, Effort } from './tasks'

export type Occ = {
  task_id: string
  /** data prevista, YYYY-MM-DD */
  due_date: string
  title: string
  expected_duration: number
  effort: Effort
  assignee_mode: AssigneeMode
  /** dono da linha (painel) */
  assignee: string
  status: 'pending' | 'done'
  overdue: boolean
  done_by?: string
  duration?: number
  /** tarefa imprevista: feita avulsa, sem tarefa nem média */
  unplanned?: boolean
  /** a da tarefa, ou a da imprevista; ausente = sem categoria */
  category_id?: string
}

export type TodayData = { date: string; occurrences: Occ[] }

export function fetchToday(): Promise<TodayData> {
  return request<TodayData>('/today')
}

const occPath = (taskId: string, due: string) =>
  `/occurrences/${encodeURIComponent(taskId)}/${encodeURIComponent(due)}`

/** Sem duração, o back usa a média da tarefa. */
export async function completeOcc(taskId: string, due: string, duration?: number): Promise<void> {
  await request(`${occPath(taskId, due)}/complete`, {
    method: 'POST',
    body: duration === undefined ? undefined : JSON.stringify({ duration }),
  })
}

export async function skipOcc(taskId: string, due: string): Promise<void> {
  await request(`${occPath(taskId, due)}/skip`, { method: 'POST' })
}

/** Passa para a outra pessoa; chamar de novo devolve. */
export async function delegateOcc(taskId: string, due: string): Promise<void> {
  await request(`${occPath(taskId, due)}/delegate`, { method: 'POST' })
}

export async function undoOcc(taskId: string, due: string): Promise<void> {
  await request(`${occPath(taskId, due)}/undo`, { method: 'POST' })
}

export async function adjustDuration(taskId: string, due: string, duration: number): Promise<void> {
  await request(occPath(taskId, due), { method: 'PATCH', body: JSON.stringify({ duration }) })
}

/**
 * Painel de uma pessoa. `done` são as feitas de quem é responsável (contam no
 * progresso); `helped`, as que ela fez para a outra pessoa (só aparecem).
 */
export type Panel = { overdue: Occ[]; pending: Occ[]; done: Occ[]; helped: Occ[] }

export function panelOf(list: Occ[], alias: string): Panel {
  const mine = list.filter((o) => o.assignee === alias)
  return {
    overdue: mine.filter((o) => o.status === 'pending' && o.overdue),
    pending: mine.filter((o) => o.status === 'pending' && !o.overdue),
    done: mine.filter((o) => o.status === 'done'),
    helped: list.filter((o) => o.status === 'done' && o.done_by === alias && o.assignee !== alias),
  }
}

/** Data civil sem fuso (meio-dia UTC evita virar o dia). */
function civil(date: string): Date {
  return new Date(`${date}T12:00:00Z`)
}

/** "Terça, 15 de dezembro" */
export function headerDate(date: string): string {
  const d = civil(date)
  return `${DAY_NAMES[d.getUTCDay()]}, ${d.getUTCDate()} de ${MONTH_NAMES[d.getUTCMonth()]}`
}

/** "ontem", o dia da semana até 6 dias atrás, depois "dd/mm". */
export function overdueLabel(due: string, today: string): string {
  const d = civil(due)
  const days = Math.round((civil(today).getTime() - d.getTime()) / 86_400_000)
  if (days === 1) return 'ontem'
  if (days < 7) return DAY_NAMES[d.getUTCDay()].toLowerCase()
  const dd = String(d.getUTCDate()).padStart(2, '0')
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0')
  return `${dd}/${mm}`
}

/** "55 min", "1h05", "2h" */
export function formatMinutes(min: number): string {
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`
}

export function summaryLabel(p: Panel, isMe: boolean, name: string): string {
  const prefix = isMe ? 'Seu dia' : `Dia de ${name}`
  const open = [...p.overdue, ...p.pending]
  if (open.length === 0) return `${prefix}: nada pendente`
  const total = open.reduce((sum, o) => sum + o.expected_duration, 0)
  const count = open.length === 1 ? '1 tarefa' : `${open.length} tarefas`
  return `${prefix}: ${count} · cerca de ${formatMinutes(total)}`
}

/** "1 de 4 feita": feitas hoje de (pendentes de hoje + feitas). */
export function progressLabel(p: Panel): string {
  const done = p.done.length
  return `${done} de ${done + p.pending.length} ${done === 1 || done === 0 ? 'feita' : 'feitas'}`
}

export const EFFORT_LABEL: Record<Effort, string> = { light: 'Leve', medium: 'Médio', heavy: 'Pesado' }

/** "20 min · Leve · Alternada" ou o nome de quem é fixo. */
export function detailLabel(o: Occ, byId: (id: string) => User | undefined): string {
  const who = o.assignee_mode === 'alternating' ? 'Alternada' : (byId(o.assignee)?.name ?? '')
  return [formatMinutes(o.expected_duration), EFFORT_LABEL[o.effort], who].filter(Boolean).join(' · ')
}
