// Horas (GET /hours): o tempo de cada pessoa num mês, tarefa por tarefa. Vem
// o mês inteiro, e o front filtra e soma: trocar um filtro não busca de novo.
import { request } from './api'
import { NO_CATEGORY, type Category } from './categories'
import { MONTH_NAMES, capitalize } from './recurrence'
import { NEUTRAL } from './theme'

/** O tempo de uma pessoa numa tarefa. */
export type Entry = {
  user: string
  task_id: string
  /** o título e a categoria de agora: os da tarefa, mesmo excluída, ou os da imprevista */
  title: string
  category_id?: string
  unplanned?: boolean
  /** feito no mês */
  minutes: number
  count: number
  /** em aberto até o fim do mês, pela duração média (só se pedido) */
  forecast_minutes?: number
  forecast_count?: number
}

/** Dia YYYY-MM-DD do mês que vem `n` depois de `month` (YYYY-MM); dia 0 = último do anterior. */
function dayOf(month: string, n: number, day: number): string {
  const [year, m] = month.split('-').map(Number)
  return new Date(Date.UTC(year, m - 1 + n, day)).toISOString().slice(0, 10)
}

/** O mês (YYYY-MM) `n` depois, ou antes se negativo. */
export const addMonths = (month: string, n: number) => dayOf(month, n, 1).slice(0, 7)

/** "Dezembro de 2026" */
export function monthLabel(month: string): string {
  const [year, m] = month.split('-')
  return `${capitalize(MONTH_NAMES[Number(m) - 1])} de ${year}`
}

/** O mês inteiro (YYYY-MM); com `forecast`, também o que está em aberto até o fim dele. */
export async function fetchHours(month: string, forecast: boolean): Promise<Entry[]> {
  const q = new URLSearchParams({ from: dayOf(month, 0, 1), to: dayOf(month, 1, 0) })
  if (forecast) q.set('forecast', '1')
  const { entries } = await request<{ entries: Entry[] }>(`/hours?${q}`)
  return entries
}

/** O que a tela mostra de uma categoria. */
export type Face = Pick<Category, 'id' | 'name' | 'color' | 'icon'>
type CategoryOf = (id: string | undefined) => Face | undefined

const NONE: Face = { id: NO_CATEGORY, name: 'Sem categoria', color: NEUTRAL, icon: 'ellipsis' }

export type HoursFilter = {
  /** '' = todos */
  user: string
  /** ids das categorias, com NO_CATEGORY para as sem; vazio = todas */
  categories: string[]
}

export function filterEntries(entries: Entry[], f: HoursFilter, categoryOf: CategoryOf): Entry[] {
  return entries.filter(
    (e) =>
      (!f.user || e.user === f.user) &&
      (f.categories.length === 0 || f.categories.includes((categoryOf(e.category_id) ?? NONE).id)),
  )
}

/** O que está em aberto no lugar do feito: um mês que ainda não chegou. */
export function forecastOnly(entries: Entry[]): Entry[] {
  return entries.map((e) => ({ ...e, minutes: e.forecast_minutes ?? 0, count: e.forecast_count ?? 0 }))
}

/** O tempo de uma categoria e de onde ele vem. */
export type Slice = { category: Face; minutes: number; entries: Entry[] }

/** O tempo por categoria, da maior para a menor. Só as que têm algum. */
export function byCategory(entries: Entry[], categoryOf: CategoryOf): Slice[] {
  const slices = new Map<string, Slice>()
  for (const e of entries) {
    if (e.minutes === 0) continue
    const category = categoryOf(e.category_id) ?? NONE
    const slice = slices.get(category.id) ?? { category, minutes: 0, entries: [] }
    slice.minutes += e.minutes
    slice.entries.push(e)
    slices.set(category.id, slice)
  }
  return longestFirst([...slices.values()], (s) => s.category.name)
}

export type TaskTime = { id: string; title: string; unplanned: boolean; minutes: number; count: number }

/** O tempo por tarefa, somando quem fez, da maior para a menor. */
export function byTask(entries: Entry[]): TaskTime[] {
  const rows = new Map<string, TaskTime>()
  for (const e of entries) {
    const row = rows.get(e.task_id) ?? { id: e.task_id, title: e.title, unplanned: !!e.unplanned, minutes: 0, count: 0 }
    row.minutes += e.minutes
    row.count += e.count
    rows.set(e.task_id, row)
  }
  return longestFirst([...rows.values()], (r) => r.title)
}

/** Do maior tempo para o menor; no empate, em ordem de nome. */
function longestFirst<T extends { minutes: number }>(list: T[], name: (item: T) => string): T[] {
  return list.sort((a, b) => b.minutes - a.minutes || name(a).localeCompare(name(b), 'pt-BR'))
}

/** O feito de uma pessoa e o esperado dela: o feito mais o que está em aberto. */
export function progress(entries: Entry[], user: string): { done: number; expected: number } {
  const out = { done: 0, expected: 0 }
  for (const e of entries) {
    if (e.user !== user) continue
    out.done += e.minutes
    out.expected += e.minutes + (e.forecast_minutes ?? 0)
  }
  return out
}

/** Porcentagem inteira. 100 só com tudo e 0 só sem nada, para o arredondamento não enganar. */
export function percent(part: number, total: number): number {
  if (part === 0) return 0
  if (part === total) return 100
  return Math.min(99, Math.max(1, Math.round((part * 100) / total)))
}

/** "0min", "45min", "2h", "3h 05min". */
export function hoursLabel(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m}min`
  if (m === 0) return `${h}h`
  return `${h}h ${String(m).padStart(2, '0')}min`
}

/** "1 vez", "15 vezes". */
export const timesLabel = (n: number) => (n === 1 ? '1 vez' : `${n} vezes`)
