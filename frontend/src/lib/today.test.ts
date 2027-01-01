import { describe, expect, it } from 'vitest'
import { mockApi, jsonResponse, userA, userB } from '../test-utils'
import {
  actionsOf,
  addDays,
  anticipatedLabel,
  completeOcc,
  dayProgress,
  daySummaryLabel,
  dayNavLabel,
  fetchDay,
  windowEnd,
  nextDay,
  prevDay,
  detailLabel,
  formatMinutes,
  headerDate,
  overdueLabel,
  panelOf,
  progressLabel,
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

  it('quantas das de hoje já foram feitas, sem contar as atrasadas', () => {
    const p = panelOf(
      [
        occ({ overdue: true }),
        occ({ task_id: 't2' }),
        occ({ task_id: 't3' }),
        occ({ task_id: 't4', status: 'done', duration: 10 }),
      ],
      'user-a',
    )
    expect(progressLabel(p)).toBe('1 de 3 feita')
    const two = panelOf([occ({ status: 'done' }), occ({ task_id: 't2', status: 'done' })], 'user-a')
    expect(progressLabel(two)).toBe('2 de 2 feitas')
  })

  it('progresso do dia, em minutos: o tempo real das feitas, e as em aberto pela média, com as atrasadas', () => {
    const list = [
      occ({ task_id: 't1', due_date: '2026-12-13', overdue: true, expected_duration: 10 }),
      occ({ task_id: 't1', due_date: '2026-12-14', overdue: true, expected_duration: 10 }),
      occ({ task_id: 't2' }),
      occ({ task_id: 't3', status: 'done', done_by: 'user-a', duration: 10 }), // a média é 20
      occ({ task_id: 't4', assignee: 'user-b', expected_duration: 45 }),
      occ({ task_id: 't5', assignee: 'user-b', status: 'done', done_by: 'user-a', duration: 30 }), // conta no dia de Bruno
    ]
    expect(dayProgress(panelOf(list, 'user-a'))).toEqual({ done: 10, total: 50 })
    expect(dayProgress(panelOf(list, 'user-b'))).toEqual({ done: 30, total: 75 })
  })

  it('a feita sem o tempo gravado conta pela média', () => {
    expect(dayProgress(panelOf([occ({ status: 'done', done_by: 'user-a' })], 'user-a'))).toEqual({ done: 20, total: 20 })
  })

  it('a adiantada conta no dia em que foi feita; sem nada, zero', () => {
    const early = occ({ due_date: '2026-12-19', status: 'done', done_by: 'user-a', duration: 40 })
    expect(dayProgress(panelOf([early, occ({ task_id: 't2' })], 'user-a'))).toEqual({ done: 40, total: 60 })
    expect(dayProgress(panelOf([], 'user-a'))).toEqual({ done: 0, total: 0 })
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

describe('dias futuros', () => {
  it('soma dias e acha o fim da janela (fim do 3º mês depois do atual)', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
    expect(windowEnd('2026-12-22')).toBe('2027-03-31')
    expect(windowEnd('2026-11-30')).toBe('2027-02-28')
    expect(windowEnd('2027-01-31')).toBe('2027-04-30')
    expect(windowEnd('2027-10-01')).toBe('2028-01-31')
  })

  it('navegação para em Hoje e no fim da janela', () => {
    expect(prevDay('2026-12-22', '2026-12-22')).toBeNull()
    expect(prevDay('2026-12-23', '2026-12-22')).toBe('2026-12-22')
    expect(nextDay('2026-12-22', '2026-12-22')).toBe('2026-12-23')
    expect(nextDay('2027-03-30', '2026-12-22')).toBe('2027-03-31')
    expect(nextDay('2027-03-31', '2026-12-22')).toBeNull()
  })

  it('rótulo da navegação: Hoje, Amanhã, depois dia da semana e data', () => {
    expect(dayNavLabel('2026-12-22', '2026-12-22')).toBe('Hoje')
    expect(dayNavLabel('2026-12-23', '2026-12-22')).toBe('Amanhã')
    expect(dayNavLabel('2026-12-26', '2026-12-22')).toBe('Sábado, 26/12')
    expect(dayNavLabel('2027-01-04', '2026-12-22')).toBe('Segunda, 04/01')
  })

  it('resumo do dia futuro conta concretas e fantasmas', () => {
    const two = panelOf([occ({ expected_duration: 20 }), occ({ task_id: 't2', expected_duration: 45, ghost: true })], 'user-a')
    expect(daySummaryLabel(two, '2026-12-26', '2026-12-22')).toBe('2 tarefas no sábado · cerca de 1h05')
    expect(daySummaryLabel(panelOf([occ({})], 'user-a'), '2026-12-25', '2026-12-22')).toBe('1 tarefa na sexta · cerca de 20 min')
    expect(daySummaryLabel(panelOf([occ({})], 'user-a'), '2027-01-05', '2026-12-22')).toBe('1 tarefa em 05/01 · cerca de 20 min')
    expect(daySummaryLabel(panelOf([], 'user-a'), '2026-12-23', '2026-12-22')).toBe('Nada previsto amanhã')
  })

  it('ações vêm do back; fantasma não tem nenhuma; sem a lista, todas', () => {
    expect(actionsOf(occ({ actions: ['delegate', 'skip'] }))).toEqual(['delegate', 'skip'])
    expect(actionsOf(occ({ ghost: true }))).toEqual([])
    expect(actionsOf(occ({}))).toEqual(['complete', 'delegate', 'skip'])
  })

  it('adiantada de: dia da semana e data', () => {
    expect(anticipatedLabel('2026-12-26')).toBe('adiantada de sábado, 26/12')
  })

  it('busca um dia futuro', async () => {
    const calls = mockApi({ 'GET /day/2026-12-23': () => jsonResponse(200, { date: '2026-12-23', occurrences: [] }) })
    expect(await fetchDay('2026-12-23')).toEqual({ date: '2026-12-23', occurrences: [] })
    expect(calls[0].path).toBe('/day/2026-12-23')
  })
})
