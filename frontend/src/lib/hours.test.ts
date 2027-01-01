import { describe, expect, it } from 'vitest'
import { NO_CATEGORY } from './categories'
import {
  addMonths,
  byCategory,
  byTask,
  fetchHours,
  filterEntries,
  forecastOnly,
  hoursLabel,
  monthLabel,
  percent,
  progress,
  timesLabel,
  type Entry,
  type HoursFilter,
  type Slice,
} from './hours'
import { catKitchen, catLaundry, categories, decemberEntries, jsonResponse, mockApi } from '../test-utils'

const categoryOf = (id: string | undefined) => categories.find((c) => c.id === id)
const entry = (patch: Partial<Entry>): Entry => ({ user: 'user-a', task_id: 't9', title: 'X', minutes: 10, count: 1, ...patch })
const times = (slices: Slice[]) => slices.map((s) => [s.category.name, s.minutes])

describe('meses', () => {
  it('anda de mês em mês, virando o ano', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-12', 3)).toBe('2027-03')
    expect(addMonths('2027-01', -1)).toBe('2026-12')
    expect(addMonths('2026-12', -10)).toBe('2026-02')
  })
  it('nome com o ano', () => {
    expect(monthLabel('2026-12')).toBe('Dezembro de 2026')
    expect(monthLabel('2027-03')).toBe('Março de 2027')
  })
  it('busca o mês inteiro, e o previsto só quando pedido', async () => {
    const calls = mockApi({ 'GET /hours': () => jsonResponse(200, { from: 'a', to: 'b', totals: [], entries: decemberEntries }) })
    expect(await fetchHours('2026-12', true)).toEqual(decemberEntries)
    await fetchHours('2026-02', false)
    expect(calls.map((c) => c.query)).toEqual(['?from=2026-12-01&to=2026-12-31&forecast=1', '?from=2026-02-01&to=2026-02-28'])
  })
})

describe('filtros', () => {
  const all: HoursFilter = { user: '', categories: [] }
  it('pessoa e categoria somam', () => {
    const ids = (f: Partial<HoursFilter>) => filterEntries(decemberEntries, { ...all, ...f }, categoryOf).map((e) => `${e.user} ${e.task_id}`)
    expect(ids({})).toHaveLength(5)
    expect(ids({ user: 'user-a' })).toEqual(['user-a t1', 'user-a t2'])
    expect(ids({ categories: ['c1'] })).toEqual(['user-a t1', 'user-b t1'])
    expect(ids({ categories: ['c1', 'c2'] })).toHaveLength(5)
    expect(ids({ user: 'user-b', categories: ['c2'] })).toEqual(['user-b t2', 'user-b unplanned:u1'])
  })
  it('"Sem categoria" pega a sem e a que não existe mais', () => {
    const list = [entry({ task_id: 'sem' }), entry({ task_id: 'sumiu', category_id: 'c9' }), entry({ task_id: 'com', category_id: 'c1' })]
    expect(filterEntries(list, { user: '', categories: [NO_CATEGORY] }, categoryOf).map((e) => e.task_id)).toEqual(['sem', 'sumiu'])
  })
})

describe('byCategory', () => {
  it('soma por categoria, da maior para a menor', () => {
    const slices = byCategory(decemberEntries, categoryOf)
    expect(slices.map((s) => s.category)).toEqual([catKitchen, catLaundry])
    expect(times(slices)).toEqual([['Cozinha', 300], ['Lavanderia', 130]])
    // o que só está em aberto não entra
    expect(slices[1].entries.map((e) => `${e.user} ${e.task_id}`)).toEqual(['user-a t2', 'user-b unplanned:u1'])
  })
  it('junta numa fatia cinza o que não tem categoria', () => {
    const [slice, ...rest] = byCategory([entry({ minutes: 5 }), entry({ user: 'user-b', category_id: 'c9', minutes: 7 })], categoryOf)
    expect(rest).toEqual([])
    expect(slice).toMatchObject({ category: { id: NO_CATEGORY, name: 'Sem categoria', color: '#8a86a0' }, minutes: 12 })
  })
  it('com o mesmo tempo, em ordem de nome', () => {
    const list = [entry({ category_id: 'c2' }), entry({ category_id: 'c1' })]
    expect(times(byCategory(list, categoryOf))).toEqual([['Cozinha', 10], ['Lavanderia', 10]])
  })
})

describe('byTask', () => {
  it('soma as duas pessoas, da maior para a menor, com a marca da imprevista', () => {
    expect(byTask(filterEntries(decemberEntries, { user: '', categories: ['c1'] }, categoryOf))).toEqual([
      { id: 't1', title: 'Lavar a louça', unplanned: false, minutes: 300, count: 15 },
    ])
    const list = [entry({ title: 'B' }), entry({ task_id: 't8', title: 'A' }), entry({ task_id: 'unplanned:u1', title: 'C', unplanned: true, minutes: 30 })]
    expect(byTask(list).map((t) => [t.title, t.unplanned])).toEqual([['C', true], ['A', false], ['B', false]])
  })
})

it('forecastOnly troca o feito pelo que está em aberto', () => {
  const planned = forecastOnly(decemberEntries)
  expect(times(byCategory(planned, categoryOf))).toEqual([['Cozinha', 120], ['Lavanderia', 90]])
  expect(byTask(byCategory(planned, categoryOf)[1].entries)).toEqual([
    { id: 't2', title: 'Estender a roupa', unplanned: false, minutes: 90, count: 3 },
  ])
})

it('progress: o feito de cada um contra o próprio esperado', () => {
  expect(progress(decemberEntries, 'user-a')).toEqual({ done: 290, expected: 420 })
  expect(progress(decemberEntries, 'user-b')).toEqual({ done: 140, expected: 220 })
  expect(progress([], 'user-a')).toEqual({ done: 0, expected: 0 })
})

describe('textos', () => {
  it('percent arredonda', () => {
    expect([percent(300, 430), percent(130, 430), percent(290, 420), percent(140, 220)]).toEqual([70, 30, 69, 64])
    expect([percent(0, 90), percent(90, 90), percent(0, 0)]).toEqual([0, 100, 0])
    expect(percent(23, 40)).toBe(58) // 57,5
  })
  it('percent: 100 só com tudo, e 0 só sem nada', () => {
    expect(percent(2399, 2400)).toBe(99)
    expect(percent(5, 2400)).toBe(1)
  })
  it('hoursLabel', () => {
    expect(hoursLabel(0)).toBe('0min')
    expect(hoursLabel(45)).toBe('45min')
    expect(hoursLabel(120)).toBe('2h')
    expect(hoursLabel(185)).toBe('3h 05min')
    expect(hoursLabel(905)).toBe('15h 05min')
  })
  it('timesLabel', () => {
    expect(timesLabel(1)).toBe('1 vez')
    expect(timesLabel(15)).toBe('15 vezes')
  })
})
