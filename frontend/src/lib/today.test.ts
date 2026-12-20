import { describe, expect, it } from 'vitest'
import { mockApi, jsonResponse, userA, userB } from '../test-utils'
import {
  completeOcc,
  detailLabel,
  formatMinutes,
  headerDate,
  overdueLabel,
  panelOf,
  progressLabel,
  summaryLabel,
  type Occ,
} from './today'

function occ(patch: Partial<Occ>): Occ {
  return {
    task_id: 't1',
    due_date: '2026-12-15',
    title: 'Louça',
    expected_duration: 20,
    effort: 'light',
    assignee_mode: 'alternating',
    assignee: 'user-a',
    status: 'pending',
    overdue: false,
    ...patch,
  }
}

const byId = (id: string) => [userA, userB].find((u) => u.id === id)

describe('today', () => {
  it('data do cabeçalho', () => {
    expect(headerDate('2026-12-15')).toBe('Terça, 15 de dezembro')
    expect(headerDate('2027-01-01')).toBe('Sexta, 1 de janeiro')
  })

  it('rótulo da atrasada', () => {
    expect(overdueLabel('2026-12-14', '2026-12-15')).toBe('ontem')
    expect(overdueLabel('2026-12-13', '2026-12-15')).toBe('domingo')
    expect(overdueLabel('2026-12-09', '2026-12-15')).toBe('quarta')
    expect(overdueLabel('2026-12-08', '2026-12-15')).toBe('08/12')
    expect(overdueLabel('2026-12-31', '2027-01-01')).toBe('ontem')
  })

  it('minutos', () => {
    expect(formatMinutes(55)).toBe('55 min')
    expect(formatMinutes(65)).toBe('1h05')
    expect(formatMinutes(120)).toBe('2h')
  })

  it('separa o painel de cada pessoa', () => {
    const list = [
      occ({ due_date: '2026-12-14', overdue: true }),
      occ({ due_date: '2026-12-15' }),
      occ({ task_id: 't2', assignee: 'user-b' }),
      occ({ task_id: 't3', status: 'done', done_by: 'user-b', duration: 30 }),
    ]
    const a = panelOf(list, 'user-a')
    expect(a.overdue.map((o) => o.due_date)).toEqual(['2026-12-14'])
    expect(a.pending.map((o) => o.task_id)).toEqual(['t1'])
    expect(a.done.map((o) => o.task_id)).toEqual(['t3'])
    expect(panelOf(list, 'user-b').pending.map((o) => o.task_id)).toEqual(['t2'])
  })

  it('a feita por outra pessoa aparece também no painel de quem fez, sem contar no progresso', () => {
    const list = [
      occ({ task_id: 't3', status: 'done', done_by: 'user-b', duration: 30 }),
      occ({ task_id: 't4', status: 'done', done_by: 'user-a', duration: 10 }),
      occ({ task_id: 't5', assignee: 'user-b' }),
    ]
    const a = panelOf(list, 'user-a')
    expect(a.done.map((o) => o.task_id)).toEqual(['t3', 't4'])
    expect(a.helped).toEqual([])
    const b = panelOf(list, 'user-b')
    expect(b.done).toEqual([])
    expect(b.helped.map((o) => o.task_id)).toEqual(['t3'])
    expect(progressLabel(b)).toBe('0 de 1 feita')
  })

  it('resumo e progresso', () => {
    const p = panelOf(
      [
        occ({ overdue: true, expected_duration: 5 }),
        occ({ task_id: 't2', expected_duration: 40 }),
        occ({ task_id: 't3', expected_duration: 20 }),
        occ({ task_id: 't4', status: 'done', duration: 10 }),
      ],
      'user-a',
    )
    expect(summaryLabel(p, true, 'Ana')).toBe('Seu dia: 3 tarefas · cerca de 1h05')
    expect(summaryLabel(p, false, 'Ana')).toBe('Dia de Ana: 3 tarefas · cerca de 1h05')
    expect(progressLabel(p)).toBe('1 de 3 feita')
    const empty = panelOf([], 'user-a')
    expect(summaryLabel(empty, true, 'Ana')).toBe('Seu dia: nada pendente')
    const one = panelOf([occ({ expected_duration: 10 })], 'user-a')
    expect(summaryLabel(one, false, 'Bruno')).toBe('Dia de Bruno: 1 tarefa · cerca de 10 min')
    const two = panelOf([occ({ status: 'done' }), occ({ task_id: 't2', status: 'done' })], 'user-a')
    expect(progressLabel(two)).toBe('2 de 2 feitas')
  })

  it('detalhe da linha', () => {
    expect(detailLabel(occ({}), byId)).toBe('20 min · Leve · Alternada')
    expect(detailLabel(occ({ assignee_mode: 'fixed', effort: 'heavy', assignee: 'user-b' }), byId)).toBe('20 min · Pesado · Bruno')
  })

  it('concluir manda a duração só quando escolhida', async () => {
    const calls = mockApi({
      'POST /occurrences/t1/2026-12-15/complete': () => jsonResponse(200, { occurrence: {} }),
    })
    await completeOcc('t1', '2026-12-15')
    await completeOcc('t1', '2026-12-15', 35)
    expect(calls.map((c) => c.body)).toEqual([undefined, { duration: 35 }])
  })
})
