import { describe, expect, it } from 'vitest'
import { dayLabel, groupByDay, type HistoryItem } from './history'

const item = (patch: Partial<HistoryItem>): HistoryItem => ({
  task_id: 't1',
  due_date: '2026-12-15',
  title: 'Louça',
  effort: 'light',
  assignee: 'user-a',
  done_by: 'user-a',
  duration: 20,
  resolved_date: '2026-12-15',
  resolved_at: '2026-12-15T10:00:00-03:00',
  task_active: true,
  ...patch,
})

describe('history', () => {
  it('agrupa por dia da conclusão mantendo a ordem', () => {
    const groups = groupByDay([
      item({ task_id: 'a', resolved_date: '2026-12-16' }),
      item({ task_id: 'b', resolved_date: '2026-12-16' }),
      item({ task_id: 'c', resolved_date: '2026-12-14' }),
    ])
    expect(groups.map((g) => [g.date, g.items.map((i) => i.task_id).join('')])).toEqual([
      ['2026-12-16', 'ab'],
      ['2026-12-14', 'c'],
    ])
  })

  it('rótulo do dia', () => {
    expect(dayLabel('2026-12-16', '2026-12-16')).toBe('Hoje')
    expect(dayLabel('2026-12-15', '2026-12-16')).toBe('Ontem')
    expect(dayLabel('2026-12-13', '2026-12-16')).toBe('Domingo, 13 de dezembro')
  })
})
