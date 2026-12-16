import { describe, expect, it } from 'vitest'
import { dateLabel, describeTask, everyLabel } from './recurrence'
import type { TaskInput } from './tasks'

const base: TaskInput = {
  title: 'x',
  expected_duration: 20,
  effort: 'light',
  freq: 'daily',
  interval: 1,
  repeat_from: 'due',
  assignee_mode: 'fixed',
  assignee: 'user-a',
}

describe('describeTask', () => {
  const cases: Array<[string, Partial<TaskInput>, string]> = [
    ['diária', {}, 'Todo dia · 20 min'],
    ['a cada 3 dias', { interval: 3, expected_duration: 10 }, 'A cada 3 dias · 10 min'],
    ['domingo', { freq: 'weekly', weekdays: [0], expected_duration: 45 }, 'Todo domingo · 45 min'],
    ['sábado', { freq: 'weekly', weekdays: [6] }, 'Todo sábado · 20 min'],
    ['segunda', { freq: 'weekly', weekdays: [1] }, 'Toda segunda · 20 min'],
    ['dois dias', { freq: 'weekly', weekdays: [2, 5], expected_duration: 40 }, 'Ter e sex · 40 min'],
    ['três dias', { freq: 'weekly', weekdays: [1, 3, 5], expected_duration: 5 }, 'Seg, qua, sex · 5 min'],
    ['sete dias', { freq: 'weekly', weekdays: [0, 1, 2, 3, 4, 5, 6] }, 'Todo dia · 20 min'],
    ['quinzenal', { freq: 'weekly', interval: 2, weekdays: [1, 4] }, 'A cada 2 semanas, seg e qui · 20 min'],
    ['quinzenal um dia', { freq: 'weekly', interval: 2, weekdays: [6] }, 'A cada 2 semanas, sábado · 20 min'],
    ['mensal', { freq: 'monthly', month_day: 1, expected_duration: 60 }, 'Todo mês, dia 1 · 60 min'],
    ['trimestral', { freq: 'monthly', interval: 3, month_day: 10 }, 'A cada 3 meses, dia 10 · 20 min'],
    ['anual', { freq: 'yearly', month: 12, month_day: 15 }, 'Todo ano, 15 de dezembro · 20 min'],
    ['bienal', { freq: 'yearly', interval: 2, month: 2, month_day: 29 }, 'A cada 2 anos, 29 de fevereiro · 20 min'],
    ['após feita N', { freq: 'weekly', interval: 2, repeat_from: 'completion', expected_duration: 25 }, 'A cada 2 semanas após feita · 25 min'],
    ['após feita 1 semana', { freq: 'weekly', repeat_from: 'completion' }, 'Toda semana após feita · 20 min'],
    ['após feita 1 dia', { repeat_from: 'completion' }, 'Todo dia após feita · 20 min'],
    ['após feita 1 mês', { freq: 'monthly', repeat_from: 'completion' }, 'Todo mês após feita · 20 min'],
    ['após feita 3 anos', { freq: 'yearly', interval: 3, repeat_from: 'completion' }, 'A cada 3 anos após feita · 20 min'],
  ]
  it.each(cases)('%s', (_, patch, want) => {
    expect(describeTask({ ...base, ...patch })).toBe(want)
  })
})

describe('everyLabel', () => {
  it.each([
    ['daily', 1, '1 dia'],
    ['daily', 2, '2 dias'],
    ['weekly', 1, '1 semana'],
    ['monthly', 1, '1 mês'],
    ['monthly', 4, '4 meses'],
    ['yearly', 2, '2 anos'],
  ] as const)('%s %i', (freq, n, want) => {
    expect(everyLabel(freq, n)).toBe(want)
  })
})

describe('dateLabel', () => {
  it('mensal e anual', () => {
    expect(dateLabel('monthly', 15, 12)).toBe('No dia 15 de cada mês')
    expect(dateLabel('yearly', 15, 12)).toBe('Em 15 de dezembro')
    expect(dateLabel('yearly', 1, 1)).toBe('Em 1 de janeiro')
  })
})
