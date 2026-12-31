// Histórico das feitas (GET /history), mais recente primeiro.
import { request } from './api'
import { headerDate } from './today'
import type { Effort } from './tasks'

export type HistoryItem = {
  task_id: string
  due_date: string
  title: string
  effort: Effort
  /** dono da ocorrência (painel) */
  assignee: string
  done_by: string
  duration: number
  /** dia da conclusão, YYYY-MM-DD em São Paulo */
  resolved_date: string
  resolved_at: string
  /** falso se a tarefa foi excluída: sem ações */
  task_active: boolean
  /** tarefa imprevista (feita avulsa, sem tarefa) */
  unplanned?: boolean
  /** a atual da tarefa (mesmo excluída), ou a da imprevista */
  category_id?: string
}

export type HistoryFilter = {
  /** todos (''), um alias ou só as imprevistas (UNPLANNED_FILTER) */
  by: string
  /** ids das categorias, com NO_CATEGORY para as sem; vazio = todas */
  categories: string[]
}

export const UNPLANNED_FILTER = 'unplanned'

export type HistoryPage = { items: HistoryItem[]; next_cursor: string }

export function fetchHistory({ by, categories }: HistoryFilter, cursor = ''): Promise<HistoryPage> {
  const q = new URLSearchParams()
  if (by === UNPLANNED_FILTER) q.set('unplanned', '1')
  else if (by) q.set('by', by)
  if (categories.length) q.set('category', categories.join())
  if (cursor) q.set('cursor', cursor)
  const qs = q.toString()
  return request<HistoryPage>(`/history${qs ? `?${qs}` : ''}`)
}

export type DayGroup = { date: string; items: HistoryItem[] }

/** Agrupa itens consecutivos do mesmo dia (a lista já vem ordenada). */
export function groupByDay(items: HistoryItem[]): DayGroup[] {
  const groups: DayGroup[] = []
  for (const it of items) {
    const last = groups[groups.length - 1]
    if (last?.date === it.resolved_date) last.items.push(it)
    else groups.push({ date: it.resolved_date, items: [it] })
  }
  return groups
}

/** Data de hoje em São Paulo (YYYY-MM-DD), como o back calcula. */
export function todaySP(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(now)
}

/** "Hoje", "Ontem", depois "Domingo, 13 de dezembro". */
export function dayLabel(date: string, today: string): string {
  if (date === today) return 'Hoje'
  const yesterday = new Date(`${today}T12:00:00Z`)
  yesterday.setUTCDate(yesterday.getUTCDate() - 1)
  if (date === yesterday.toISOString().slice(0, 10)) return 'Ontem'
  return headerDate(date)
}
