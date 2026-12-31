// Tarefa imprevista (POST /unplanned): um afazer avulso, sem tarefa.
import { request } from './api'
import type { Effort } from './tasks'
import { addDays } from './today'

export type UnplannedInput = {
  title: string
  /** YYYY-MM-DD, de hoje ao fim da janela */
  date: string
  duration: number
  effort: Effort
  /** quem faz */
  assignee: string
  category_id: string
}

export const UNPLANNED_MAX_DURATION = 240

/** pergunta antes de excluir (Hoje e Histórico) */
export const UNPLANNED_DELETE_CONFIRM = 'Excluir esta imprevista? Não dá para desfazer.'

export async function createUnplanned(input: UnplannedInput): Promise<void> {
  await request('/unplanned', { method: 'POST', body: JSON.stringify(input) })
}

/** "{título}: pendente para hoje", "para amanhã" ou "para 05/01". */
export function unplannedToast(title: string, date: string, today: string): string {
  const [, m, d] = date.split('-')
  const when = date === today ? 'hoje' : date === addDays(today, 1) ? 'amanhã' : `${d}/${m}`
  return `${title}: pendente para ${when}`
}
