// Painel de horas (GET /hours): total de cada pessoa por semana ou mês.
import { request } from './api'
import { MONTH_NAMES } from './recurrence'

export type Total = { user: string; minutes: number; count: number }
export type HoursData = { from: string; to: string; totals: Total[] }
export type PeriodKind = 'week' | 'month'
export type Period = { from: string; to: string; label: string }

export function fetchHours(from: string, to: string): Promise<HoursData> {
  return request<HoursData>(`/hours?${new URLSearchParams({ from, to })}`)
}

// Datas civis ao meio-dia UTC: somar dias nunca cruza a meia-noite.
const civil = (date: string) => new Date(`${date}T12:00:00Z`)
const iso = (d: Date) => d.toISOString().slice(0, 10)
function addDays(d: Date, n: number): Date {
  const out = new Date(d)
  out.setUTCDate(out.getUTCDate() + n)
  return out
}
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function weekLabel(from: Date, to: Date): string {
  const [fd, fm, fy] = [from.getUTCDate(), from.getUTCMonth(), from.getUTCFullYear()]
  const [td, tm, ty] = [to.getUTCDate(), to.getUTCMonth(), to.getUTCFullYear()]
  if (fy !== ty) return `${fd} de ${MONTH_NAMES[fm]} de ${fy} a ${td} de ${MONTH_NAMES[tm]} de ${ty}`
  if (fm !== tm) return `${fd} de ${MONTH_NAMES[fm]} a ${td} de ${MONTH_NAMES[tm]}`
  return `${fd} a ${td} de ${MONTH_NAMES[tm]}`
}

/**
 * Período `offset` passos antes (negativo) do atual. A semana vai de segunda
 * a domingo; o mês é o mês civil inteiro. `today` é YYYY-MM-DD em São Paulo.
 */
export function periodOf(kind: PeriodKind, offset: number, today: string): Period {
  const t = civil(today)
  if (kind === 'week') {
    const monday = addDays(t, -((t.getUTCDay() + 6) % 7) + offset * 7)
    const sunday = addDays(monday, 6)
    return { from: iso(monday), to: iso(sunday), label: weekLabel(monday, sunday) }
  }
  const first = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + offset, 1, 12))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0, 12))
  return { from: iso(first), to: iso(last), label: `${capitalize(MONTH_NAMES[first.getUTCMonth()])} de ${first.getUTCFullYear()}` }
}

/** "0min", "45min", "2h", "3h 05min". */
export function hoursLabel(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m}min`
  if (m === 0) return `${h}h`
  return `${h}h ${String(m).padStart(2, '0')}min`
}

export function countLabel(n: number): string {
  if (n === 0) return 'Nenhuma tarefa feita'
  return n === 1 ? '1 tarefa feita' : `${n} tarefas feitas`
}
