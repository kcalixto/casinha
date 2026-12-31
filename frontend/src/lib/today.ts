// Aba Hoje: espelho do GET /today, do GET /day/:date e das ações de
// ocorrência, mais os textos.
import { request } from './api'
import { DAY_NAMES, MONTH_NAMES } from './recurrence'
import type { User } from './session'
import type { AssigneeMode, Effort } from './tasks'

export type Action = 'complete' | 'delegate' | 'skip' | 'delete'

export type Occ = {
  task_id: string
  /** data prevista, YYYY-MM-DD */
  due_date: string
  title: string
  expected_duration: number
  effort: Effort
  /** vazio na imprevista, que não tem vez */
  assignee_mode: AssigneeMode | ''
  /** dono da linha (painel) */
  assignee: string
  status: 'pending' | 'done'
  overdue: boolean
  done_by?: string
  duration?: number
  /** tarefa imprevista: avulsa, sem tarefa nem média */
  unplanned?: boolean
  /** a da tarefa, ou a da imprevista; ausente = sem categoria */
  category_id?: string
  /** previsão da "a partir da conclusão" num dia futuro: só leitura */
  ghost?: boolean
  /** ações aceitas pela linha em aberto (o back decide) */
  actions?: Action[]
}

export type TodayData = { date: string; occurrences: Occ[] }

export function fetchToday(): Promise<TodayData> {
  return request<TodayData>('/today')
}

/** Previsto num dia futuro (de amanhã ao fim da janela), no formato do /today. */
export function fetchDay(date: string): Promise<TodayData> {
  return request<TodayData>(`/day/${encodeURIComponent(date)}`)
}

const ALL_ACTIONS: Action[] = ['complete', 'delegate', 'skip']

/** Ações da linha: as que o back mandou; fantasma não tem nenhuma. */
export function actionsOf(o: Occ): Action[] {
  if (o.ghost) return []
  return o.actions ?? ALL_ACTIONS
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

/** Apaga de vez. Só a imprevista tem. status: o que está na tela; se já mudou, o back recusa. */
export async function deleteOcc(taskId: string, due: string, status: Occ['status']): Promise<void> {
  await request(`${occPath(taskId, due)}?status=${status}`, { method: 'DELETE' })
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

const iso = (d: Date) => d.toISOString().slice(0, 10)
const ddmm = (d: Date) => `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`

export function addDays(date: string, n: number): string {
  const d = civil(date)
  d.setUTCDate(d.getUTCDate() + n)
  return iso(d)
}

/** Último dia da janela de projeção: o fim do 3º mês depois do atual (em 22/12, 31/03). */
export function windowEnd(today: string): string {
  const t = civil(today)
  return iso(new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 4, 0, 12)))
}

/** Dia anterior na navegação da Hoje, ou null em Hoje. */
export function prevDay(date: string, today: string): string | null {
  return date > today ? addDays(date, -1) : null
}

/** Dia seguinte na navegação da Hoje, ou null no fim da janela. */
export function nextDay(date: string, today: string): string | null {
  const next = addDays(date, 1)
  return next > windowEnd(today) ? null : next
}

/** "Hoje", "Amanhã", depois "Sábado, 26/12". */
export function dayNavLabel(date: string, today: string): string {
  if (date === today) return 'Hoje'
  if (date === addDays(today, 1)) return 'Amanhã'
  const d = civil(date)
  return `${DAY_NAMES[d.getUTCDay()]}, ${ddmm(d)}`
}

/** "amanhã", "na sexta"/"no sábado" até 6 dias, depois "em 05/01". */
function whenLabel(date: string, today: string): string {
  if (date === addDays(today, 1)) return 'amanhã'
  const d = civil(date)
  const days = Math.round((d.getTime() - civil(today).getTime()) / 86_400_000)
  if (days >= 7) return `em ${ddmm(d)}`
  const wd = d.getUTCDay()
  return `${wd === 0 || wd === 6 ? 'no' : 'na'} ${DAY_NAMES[wd].toLowerCase()}`
}

/** "adiantada de sábado, 26/12": feita antes do dia previsto. */
export function anticipatedLabel(due: string): string {
  const d = civil(due)
  return `adiantada de ${DAY_NAMES[d.getUTCDay()].toLowerCase()}, ${ddmm(d)}`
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
  return ddmm(d)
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

/** Resumo de um dia futuro: "2 tarefas no sábado · cerca de 1h05". */
export function daySummaryLabel(p: Panel, date: string, today: string): string {
  const when = whenLabel(date, today)
  const open = [...p.overdue, ...p.pending]
  if (open.length === 0) return `Nada previsto ${when}`
  const total = open.reduce((sum, o) => sum + o.expected_duration, 0)
  const count = open.length === 1 ? '1 tarefa' : `${open.length} tarefas`
  return `${count} ${when} · cerca de ${formatMinutes(total)}`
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
