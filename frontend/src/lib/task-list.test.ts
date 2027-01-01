import { describe, expect, it } from 'vitest'
import { categories, jsonResponse, mockApi, task } from '../test-utils'
import { NO_FILTER, countLabel, fetchNext, filterTasks, nextLines, type NextOcc, type TaskFilter } from './task-list'

const all = [
  task({ id: 't1', title: 'Lavar a louça', category_id: 'c1', repeat_from: 'due', assignee_mode: 'alternating' }),
  task({ id: 't2', title: 'Regar as plantas', repeat_from: 'due', assignee_mode: 'fixed' }),
  task({ id: 't3', title: 'Trocar o filtro', category_id: 'c1', repeat_from: 'completion', assignee_mode: 'fixed' }),
  task({ id: 't4', title: 'Lavar roupa', category_id: 'c2', repeat_from: 'completion', assignee_mode: 'alternating' }),
]
const byId = (id: string | undefined) => categories.find((c) => c.id === id)

describe('filtros da aba Tarefas', () => {
  const ids = (f: Partial<TaskFilter>, tasks = all) => filterTasks(tasks, { ...NO_FILTER, ...f }, byId).map((t) => t.id)

  it('sem filtro, todas', () => {
    expect(ids({})).toEqual(['t1', 't2', 't3', 't4'])
  })

  it('por tipo e por repetição', () => {
    expect(ids({ mode: 'fixed' })).toEqual(['t2', 't3'])
    expect(ids({ mode: 'alternating' })).toEqual(['t1', 't4'])
    expect(ids({ repeat: 'due' })).toEqual(['t1', 't2'])
    expect(ids({ repeat: 'completion' })).toEqual(['t3', 't4'])
  })

  it('por uma ou mais categorias', () => {
    expect(ids({ categories: ['c1', 'c2'] })).toEqual(['t1', 't3', 't4'])
    expect(ids({ categories: ['-'] })).toEqual(['t2'])
    expect(ids({ categories: ['c2', '-'] })).toEqual(['t2', 't4'])
  })

  it('categoria que não está na lista conta como sem categoria, como na linha', () => {
    expect(ids({ categories: ['-'] }, [task({ id: 't5', category_id: 'c9' })])).toEqual(['t5'])
  })

  it('os três somam', () => {
    expect(ids({ mode: 'fixed', repeat: 'completion' })).toEqual(['t3'])
    expect(ids({ categories: ['c1'], repeat: 'due', mode: 'fixed' })).toEqual([])
  })

  it('o subtítulo conta as que aparecem quando há filtro', () => {
    expect(countLabel(8, 8, NO_FILTER)).toBe('8 tarefas da casa')
    expect(countLabel(1, 1, NO_FILTER)).toBe('1 tarefa da casa')
    expect(countLabel(3, 8, { ...NO_FILTER, mode: 'fixed' })).toBe('3 de 8 tarefas')
    expect(countLabel(8, 8, { ...NO_FILTER, repeat: 'due' })).toBe('8 de 8 tarefas')
    expect(countLabel(0, 1, { ...NO_FILTER, categories: ['c1'] })).toBe('0 de 1 tarefa')
  })
})

describe('próxima ocorrência', () => {
  const label = (n: Partial<NextOcc>) => nextLines({ due_date: '2026-12-16', assignee: 'user-a', overdue: false, ...n }, '2026-12-16', 'Ana').join(' ')

  it('hoje, amanhã e o dia da semana com a data', () => {
    expect(label({})).toBe('Próxima ocorrência: hoje · vez de Ana')
    expect(label({ due_date: '2026-12-17' })).toBe('Próxima ocorrência: amanhã · vez de Ana')
    expect(label({ due_date: '2027-01-01' })).toBe('Próxima ocorrência: sexta, 01/01 · vez de Ana')
  })

  it('depois da janela, com o ano', () => {
    expect(label({ due_date: '2027-03-31' })).toBe('Próxima ocorrência: quarta, 31/03 · vez de Ana')
    expect(label({ due_date: '2027-04-01' })).toBe('Próxima ocorrência: quinta, 01/04/2027 · vez de Ana')
    expect(label({ due_date: '2027-08-10' })).toBe('Próxima ocorrência: terça, 10/08/2027 · vez de Ana')
  })

  it('atrasada', () => {
    expect(label({ due_date: '2026-12-14', overdue: true })).toBe('Atrasada desde segunda, 14/12 · vez de Ana')
    expect(label({ due_date: '2026-12-15', overdue: true })).toBe('Atrasada desde terça, 15/12 · vez de Ana')
  })

  it('sem o nome da pessoa, só a data', () => {
    expect(nextLines({ due_date: '2026-12-17', assignee: 'user-a', overdue: false }, '2026-12-16', '')).toEqual(['Próxima ocorrência:', 'amanhã'])
  })

  it('vem de GET /tasks/:id/next', async () => {
    const next = { due_date: '2027-01-01', assignee: 'user-a', overdue: false }
    const calls = mockApi({ 'GET /tasks/a%2Fb/next': () => jsonResponse(200, next) })
    expect(await fetchNext('a/b')).toEqual(next)
    expect(calls).toHaveLength(1)
  })
})
