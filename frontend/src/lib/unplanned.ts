// Tarefa imprevista (POST /unplanned): uma feita avulsa, sem tarefa.
import { request } from './api'
import type { Effort } from './tasks'
import { formatMinutes, type Occ } from './today'

export type UnplannedInput = {
  title: string
  /** YYYY-MM-DD, hoje ou antes */
  date: string
  duration: number
  effort: Effort
  done_by: string
  category_id: string
}

export const UNPLANNED_MAX_DURATION = 240

/** apoio do Desfazer de uma imprevista: não há pendente para voltar */
export const UNPLANNED_UNDO_HINT = 'Apaga o registro e deixa de contar horas'

export async function createUnplanned(input: UnplannedInput): Promise<Occ> {
  const { occurrence } = await request<{ occurrence: Occ }>('/unplanned', { method: 'POST', body: JSON.stringify(input) })
  return occurrence
}

/** "{título}: contou 40 min", com "ontem" ou "em 15/12" quando não é hoje. */
export function unplannedToast(title: string, minutes: number, date: string, today: string): string {
  const base = `${title}: contou ${formatMinutes(minutes)}`
  if (date === today) return base
  const yesterday = new Date(`${today}T12:00:00Z`)
  yesterday.setUTCDate(yesterday.getUTCDate() - 1)
  if (date === yesterday.toISOString().slice(0, 10)) return `${base} ontem`
  const [, m, d] = date.split('-')
  return `${base} em ${d}/${m}`
}
