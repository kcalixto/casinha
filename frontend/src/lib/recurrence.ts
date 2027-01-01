import type { Freq, TaskInput } from './tasks'

export const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const DAY_ABBR = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
export const MONTH_NAMES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

const UNITS: Record<Freq, [string, string]> = {
  daily: ['dia', 'dias'],
  weekly: ['semana', 'semanas'],
  monthly: ['mês', 'meses'],
  yearly: ['ano', 'anos'],
}
// "Todo dia", "Toda semana", "Todo mês", "Todo ano"
const EVERY_ONE: Record<Freq, string> = {
  daily: 'Todo dia',
  weekly: 'Toda semana',
  monthly: 'Todo mês',
  yearly: 'Todo ano',
}

/** "1 semana", "3 meses" */
export function everyLabel(freq: Freq, n: number): string {
  const [one, many] = UNITS[freq]
  return `${n} ${n === 1 ? one : many}`
}

/** "No dia 15 de cada mês" / "Em 15 de dezembro" */
export function dateLabel(freq: 'monthly' | 'yearly', day: number, month: number): string {
  return freq === 'monthly' ? `No dia ${day} de cada mês` : `Em ${day} de ${MONTH_NAMES[month - 1]}`
}

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** "seg, qua, sex" · "ter e sex" · "domingo" */
function daysText(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b)
  if (sorted.length === 1) return DAY_NAMES[sorted[0]].toLowerCase()
  const abbr = sorted.map((d) => DAY_ABBR[d])
  return abbr.length === 2 ? `${abbr[0]} e ${abbr[1]}` : abbr.join(', ')
}

function schedule(t: TaskInput): string {
  const n = t.interval
  const every = n === 1 ? EVERY_ONE[t.freq] : `A cada ${everyLabel(t.freq, n)}`
  if (t.repeat_from === 'completion') return `${every} após feita`

  switch (t.freq) {
    case 'daily':
      return every
    case 'weekly': {
      const days = t.weekdays ?? []
      if (n === 1 && days.length === 7) return 'Todo dia'
      if (n === 1 && days.length === 1) {
        const d = days[0]
        return `${d === 0 || d === 6 ? 'Todo' : 'Toda'} ${DAY_NAMES[d].toLowerCase()}`
      }
      return n === 1 ? capitalize(daysText(days)) : `${every}, ${daysText(days)}`
    }
    case 'monthly':
      return `${every}, dia ${t.month_day}`
    case 'yearly':
      return `${every}, ${t.month_day} de ${MONTH_NAMES[(t.month ?? 1) - 1]}`
  }
}

/** Linha de detalhe da lista: "Seg, qua, sex · 5 min". */
export function describeTask(t: TaskInput): string {
  return `${schedule(t)} · ${t.expected_duration} min`
}
