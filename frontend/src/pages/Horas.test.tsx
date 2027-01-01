import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Horas from './Horas'
import { CategoriesProvider } from '../lib/categories-provider'
import type { Entry } from '../lib/hours'
import { saveSession } from '../lib/session'
import { UsersProvider } from '../lib/users'
import { categories, decemberEntries, deferred, jsonResponse, mockApi, userA, users, type ApiCall } from '../test-utils'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-16T15:00:00Z'))
})
afterEach(() => vi.useRealTimers())

const wash = { task_id: 't1', title: 'Lavar a louça', category_id: 'c1' }
const MONTHS: Record<string, Entry[]> = {
  '2026-10': [{ user: 'user-b', ...wash, minutes: 20, count: 1 }],
  '2026-11': [{ user: 'user-a', ...wash, minutes: 95, count: 4 }],
  '2026-12': decemberEntries,
  '2027-01': [
    { user: 'user-a', ...wash, minutes: 0, count: 0, forecast_minutes: 320, forecast_count: 16 },
    { user: 'user-b', task_id: 't2', title: 'Estender a roupa', category_id: 'c2', minutes: 0, count: 0, forecast_minutes: 80, forecast_count: 2 },
  ],
}

type Route = (c: ApiCall) => Response | Promise<Response>

/** sem `cats`, as categorias já estão carregadas */
function renderHoras({ hours, cats }: { hours?: Route; cats?: Route } = {}) {
  saveSession({ token: 'tok', user: userA })
  const calls = mockApi({
    'GET /categories': cats ?? (() => jsonResponse(200, { categories })),
    'GET /hours':
      hours ??
      ((c) => {
        const from = new URLSearchParams(c.query).get('from')!
        return jsonResponse(200, { from, to: '', totals: [], entries: MONTHS[from.slice(0, 7)] ?? [] })
      }),
  })
  const { container } = render(
    <MemoryRouter>
      <UsersProvider me={userA} initialUsers={users}>
        <CategoriesProvider initialCategories={cats ? undefined : categories}>
          <Horas />
        </CategoriesProvider>
      </UsersProvider>
    </MemoryRouter>,
  )
  return {
    /** as buscas de horas até agora */
    asked: () => calls.filter((c) => c.path === '/hours').map((c) => c.query),
    /** quantas vezes a lista de categorias foi buscada */
    askedCategories: () => calls.filter((c) => c.path === '/categories').length,
    slices: () => container.querySelectorAll('.pie-slice'),
    bars: () => [...container.querySelectorAll<HTMLElement>('.hours-bar > span')].map((b) => b.style.width),
    barColors: () => [...container.querySelectorAll<HTMLElement>('.hours-bar > span')].map((b) => b.style.background),
  }
}

const block = (name: string) => screen.getByRole('region', { name })
/** as linhas da lista de categorias: "Cozinha5h70%" */
const rows = (name = 'Por categoria') => within(block(name)).getAllByRole('button').map((b) => b.textContent)
/** o rodapé, uma pessoa por linha */
const people = (name = 'Feito e esperado') => within(block(name)).getAllByRole('listitem').map((li) => li.textContent)
const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }))

async function pickCategories(...names: string[]) {
  await click(/^Categoria/)
  const sheet = within(screen.getByRole('dialog', { name: 'Filtrar por categoria' }))
  for (const n of names) await userEvent.click(sheet.getByRole('checkbox', { name: n }))
  await userEvent.click(sheet.getByRole('button', { name: 'Aplicar' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
}

describe('Horas', () => {
  it('abre neste mês, com todos e sem filtro; semana não há mais', async () => {
    const { asked } = renderHoras()
    expect(screen.getByRole('heading', { name: 'Horas' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Dezembro de 2026/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Categoria' })).toBeInTheDocument()
    expect(screen.queryByText('Semana')).not.toBeInTheDocument()
    await screen.findByText('7h 10min')
    expect(asked()).toEqual(['?from=2026-12-01&to=2026-12-31&forecast=1'])
  })

  it('pizza, lista e o feito de cada um contra o próprio esperado', async () => {
    const { slices, bars, barColors } = renderHoras()
    expect(await within(await screen.findByRole('region', { name: 'Por categoria' })).findByText('7h 10min')).toBeInTheDocument()
    expect(slices()).toHaveLength(2)
    expect(rows()).toEqual(['Cozinha5h70%', 'Lavanderia2h 10min30%'])
    expect(people()).toEqual(['AAna69%4h 50min de 7h', 'BBruno64%2h 20min de 3h 40min'])
    expect(bars()).toEqual(['69%', '64%'])
    expect(barColors()).toEqual(['rgb(59, 111, 182)', 'rgb(180, 73, 42)']) // as cores de Ana e de Bruno
    expect(screen.getByText(/^Soma o tempo de cada tarefa feita\. Tarefas puladas não contam\. O esperado inclui/)).toBeInTheDocument()
  })

  it('o filtro de pessoa vale para tudo e não busca de novo', async () => {
    const { asked } = renderHoras()
    await screen.findByText('7h 10min')
    await click('Ana')
    expect(screen.getByRole('button', { name: 'Ana' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(block('Por categoria')).getByText('4h 50min')).toBeInTheDocument()
    expect(rows()).toEqual(['Cozinha3h 20min69%', 'Lavanderia1h 30min31%'])
    expect(people()).toEqual(['AAna69%4h 50min de 7h'])
    expect(asked()).toHaveLength(1)
  })

  it('o de categoria também, e o esperado passa a ser o dela', async () => {
    const { asked, slices } = renderHoras()
    await screen.findByText('7h 10min')
    await pickCategories('Cozinha')
    expect(rows()).toEqual(['Cozinha5h100%'])
    expect(slices()).toHaveLength(1)
    expect(people()).toEqual(['AAna67%3h 20min de 5h', 'BBruno83%1h 40min de 2h'])
    expect(asked()).toHaveLength(1)
  })

  it('mês passado: só o feito, sem esperado nem barra', async () => {
    const { asked, bars } = renderHoras()
    await screen.findByText('7h 10min')
    await click('Mês anterior')
    expect(screen.getByRole('button', { name: /^Novembro de 2026/ })).toBeInTheDocument()
    expect(await screen.findByRole('region', { name: 'Feito' })).toBeInTheDocument()
    expect(rows()).toEqual(['Cozinha1h 35min100%'])
    expect(people('Feito')).toEqual(['AAna1h 35min', 'BBruno0min'])
    expect(bars()).toEqual([])
    expect(screen.queryByText(/esperado/)).not.toBeInTheDocument()
    expect(asked().slice(1)).toEqual(['?from=2026-11-01&to=2026-11-30'])
  })

  it('mês futuro: o previsto, com as barras em 0%; para no 3º mês', async () => {
    const { asked, bars } = renderHoras()
    await screen.findByText('7h 10min')
    const next = screen.getByRole('button', { name: 'Próximo mês' })
    await userEvent.click(next)
    expect(await screen.findByRole('region', { name: 'Previsto por categoria' })).toBeInTheDocument()
    expect(within(block('Previsto por categoria')).getByText('6h 40min')).toBeInTheDocument()
    expect(rows('Previsto por categoria')).toEqual(['Cozinha5h 20min80%', 'Lavanderia1h 20min20%'])
    expect(people()).toEqual(['AAna0%0min de 5h 20min', 'BBruno0%0min de 1h 20min'])
    expect(bars()).toEqual(['0%', '0%'])
    expect(asked().slice(1)).toEqual(['?from=2027-01-01&to=2027-01-31&forecast=1'])
    await userEvent.click(next)
    await userEvent.click(next)
    expect(screen.getByRole('button', { name: /^Março de 2027/ })).toBeInTheDocument()
    expect(next).toBeDisabled()
    expect(asked()).toHaveLength(4)
  })

  it('pessoa e categoria somam, e mexer em um não desfaz o outro', async () => {
    renderHoras()
    await screen.findByText('7h 10min')
    await click('Ana')
    await pickCategories('Lavanderia')
    expect(rows()).toEqual(['Lavanderia1h 30min100%'])
    expect(people()).toEqual(['AAna75%1h 30min de 2h'])
    await click('Todos')
    expect(rows()).toEqual(['Lavanderia2h 10min100%'])
  })

  it('o filtro continua ao trocar de mês', async () => {
    renderHoras()
    await screen.findByText('7h 10min')
    await click('Ana')
    await click('Próximo mês')
    await screen.findByRole('region', { name: 'Previsto por categoria' })
    expect(people()).toEqual(['AAna0%0min de 5h 20min'])
  })

  it('sem nada, o vazio fica no lugar da pizza e o rodapé continua', async () => {
    const { slices } = renderHoras()
    await screen.findByText('7h 10min')
    const back = screen.getByRole('button', { name: 'Mês anterior' })
    for (let i = 0; i < 3; i++) await userEvent.click(back) // setembro
    expect(await screen.findByText('Nada feito neste mês.')).toBeInTheDocument()
    expect(slices()).toHaveLength(0)
    expect(people('Feito')).toEqual(['AAna0min', 'BBruno0min'])
    const next = screen.getByRole('button', { name: 'Próximo mês' })
    for (let i = 0; i < 5; i++) await userEvent.click(next) // fevereiro
    expect(await screen.findByText('Nada previsto neste mês.')).toBeInTheDocument()
    expect(people()).toEqual(['AAnaNada previsto', 'BBrunoNada previsto'])
  })

  it('sem nada só por causa do filtro, diz isso', async () => {
    renderHoras()
    await screen.findByText('7h 10min')
    await pickCategories('Sem categoria')
    expect(screen.getByText('Nada com esses filtros.')).toBeInTheDocument()
    expect(people()).toEqual(['AAnaNada previsto', 'BBrunoNada previsto'])
  })

  it('carregando é skeleton, até chegarem as horas e as categorias', async () => {
    const [hours, ready] = [deferred(), deferred()]
    renderHoras({ hours: () => hours.response, cats: () => ready.response.then(() => jsonResponse(200, { categories })) })
    expect(screen.getByRole('status', { name: 'Carregando' })).toBeInTheDocument()
    hours.send(jsonResponse(200, { entries: decemberEntries }))
    await new Promise((r) => setTimeout(r, 20))
    // só com as horas, tudo apareceria como "Sem categoria"
    expect(screen.getByRole('status', { name: 'Carregando' })).toBeInTheDocument()
    ready.send(jsonResponse(200, {}))
    await screen.findByText('7h 10min')
    expect(rows()).toEqual(['Cozinha5h70%', 'Lavanderia2h 10min30%'])
    expect(screen.queryByRole('status', { name: 'Carregando' })).not.toBeInTheDocument()
  })

  it('a resposta de um mês que já saiu da tela não vale', async () => {
    const november = deferred()
    renderHoras({
      hours: (c) => (c.query.includes('2026-11-01') ? november.response : jsonResponse(200, { entries: decemberEntries })),
    })
    await screen.findByText('7h 10min')
    await click('Mês anterior')
    await click('Próximo mês')
    await screen.findByText('7h 10min')
    november.send(jsonResponse(200, { entries: MONTHS['2026-11'] }))
    await new Promise((r) => setTimeout(r, 20))
    expect(rows()).toEqual(['Cozinha5h70%', 'Lavanderia2h 10min30%'])
  })

  it('o mês é o de São Paulo: às 22h de 31/12 ainda é dezembro', async () => {
    vi.setSystemTime(new Date('2027-01-01T01:00:00Z'))
    const { asked } = renderHoras()
    await screen.findByText('7h 10min')
    expect(screen.getByRole('button', { name: /^Dezembro de 2026/ })).toBeInTheDocument()
    expect(asked()).toEqual(['?from=2026-12-01&to=2026-12-31&forecast=1'])
  })

  it('o mês futuro que vira o atual com a tela aberta é buscado de novo', async () => {
    const { asked } = renderHoras()
    await screen.findByText('7h 10min')
    await click('Próximo mês')
    await screen.findByRole('region', { name: 'Previsto por categoria' })
    vi.setSystemTime(new Date('2027-01-01T15:00:00Z'))
    await click('Ana')
    await screen.findByRole('region', { name: 'Por categoria' })
    expect(asked().slice(2)).toEqual(['?from=2027-01-01&to=2027-01-31&forecast=1'])
  })

  it('se o mês vira com a tela aberta, o da tela passa a ser passado', async () => {
    const { asked } = renderHoras()
    await screen.findByText('7h 10min')
    vi.setSystemTime(new Date('2027-01-01T15:00:00Z'))
    await click('Ana')
    expect(await screen.findByRole('region', { name: 'Feito' })).toBeInTheDocument()
    expect(asked().slice(1)).toEqual(['?from=2026-12-01&to=2026-12-31'])
  })

  it('erro com tentar de novo', async () => {
    let fail = true
    renderHoras({ hours: () => (fail ? jsonResponse(500, { error: 'x' }) : jsonResponse(200, { entries: decemberEntries })) })
    expect(await screen.findByText('Não deu para carregar as horas.')).toBeInTheDocument()
    fail = false
    await click('Tentar de novo')
    expect(await screen.findByText('7h 10min')).toBeInTheDocument()
  })

  it('sem a lista de categorias também é erro: tudo apareceria como "Sem categoria"', async () => {
    let fail = true
    renderHoras({ cats: () => (fail ? jsonResponse(500, { error: 'x' }) : jsonResponse(200, { categories })) })
    expect(await screen.findByText('Não deu para carregar as horas.')).toBeInTheDocument()
    fail = false
    await click('Tentar de novo')
    await screen.findByText('7h 10min')
    expect(rows()).toEqual(['Cozinha5h70%', 'Lavanderia2h 10min30%'])
  })

  describe('categoria que a lista não tem', () => {
    const walk: Entry = { user: 'user-b', task_id: 't9', title: 'Passear com o cachorro', category_id: 'c9', minutes: 30, count: 1 }
    const hours: Route = (c) => jsonResponse(200, { entries: c.query.includes('2026-11-01') ? [walk] : decemberEntries })

    it('nova, do outro aparelho: a lista é buscada de novo', async () => {
      let list = categories
      renderHoras({ hours, cats: () => jsonResponse(200, { categories: list }) })
      await screen.findByText('7h 10min')
      list = [...categories, { ...categories[0], id: 'c9', name: 'Bichos' }]
      await click('Mês anterior')
      await waitFor(() => expect(rows()).toEqual(['Bichos30min100%']))
    })

    it('se continua faltando, conta como "Sem categoria", sem insistir', async () => {
      const { askedCategories } = renderHoras({ hours })
      await screen.findByText('7h 10min')
      const before = askedCategories()
      await click('Mês anterior')
      await waitFor(() => expect(rows()).toEqual(['Sem categoria30min100%']))
      await new Promise((r) => setTimeout(r, 30))
      expect(askedCategories()).toBe(before + 1)
    })
  })
})

describe('folha da categoria', () => {
  const sheet = (name: string) => screen.getByRole('dialog', { name })
  const tasks = (name: string) => within(sheet(name)).getAllByRole('listitem').map((li) => li.textContent)
  async function closeSheet() {
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fechar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  }

  it('tocar na linha ou na fatia abre as tarefas dela', async () => {
    const { slices, asked } = renderHoras()
    await screen.findByText('7h 10min')
    await click(/^Cozinha/)
    expect(within(sheet('Cozinha')).getByText('Dezembro de 2026 · 5h')).toBeInTheDocument()
    expect(tasks('Cozinha')).toEqual(['Lavar a louça15 vezes5h'])
    await closeSheet()
    await userEvent.click(slices()[1].querySelector('path')!)
    expect(within(sheet('Lavanderia')).getByText('Dezembro de 2026 · 2h 10min')).toBeInTheDocument()
    expect(tasks('Lavanderia')).toEqual(['Estender a roupa3 vezes1h 30min', 'Lavar o tapeteImprevista1 vez40min'])
    expect(asked()).toHaveLength(1)
  })

  it('segue o filtro de pessoa', async () => {
    renderHoras()
    await screen.findByText('7h 10min')
    await click('Ana')
    await click(/^Lavanderia/)
    expect(within(sheet('Lavanderia')).getByText('Dezembro de 2026 · Ana · 1h 30min')).toBeInTheDocument()
    expect(tasks('Lavanderia')).toEqual(['Estender a roupa3 vezes1h 30min'])
  })

  it('abre com o foco na lista, para rolar pelo teclado', async () => {
    renderHoras()
    await screen.findByText('7h 10min')
    await click(/^Cozinha/)
    expect(within(sheet('Cozinha')).getByRole('list', { name: 'Tarefas' })).toHaveFocus()
  })

  it('num mês futuro mostra o previsto, e diz isso', async () => {
    renderHoras()
    await screen.findByText('7h 10min')
    await click('Próximo mês')
    await screen.findByRole('region', { name: 'Previsto por categoria' })
    await click(/^Cozinha/)
    expect(within(sheet('Cozinha')).getByText('Janeiro de 2027 · previsto: 5h 20min')).toBeInTheDocument()
    expect(tasks('Cozinha')).toEqual(['Lavar a louça16 vezes5h 20min'])
  })
})

describe('escolher o mês', () => {
  const grid = () => within(screen.getByRole('dialog', { name: 'Escolher o mês' }))
  const month = (name: string) => grid().getByRole('button', { name })

  it('mostra os 12 meses do ano, com o da tela marcado e os depois do 3º mês desabilitados', async () => {
    renderHoras()
    await screen.findByText('7h 10min')
    await click(/^Dezembro de 2026/)
    expect(grid().getByText('2026')).toBeInTheDocument()
    expect(grid().getAllByRole('button', { pressed: true }).map((b) => b.textContent)).toEqual(['Dezembro'])
    expect(month('Janeiro')).toBeEnabled()
    await userEvent.click(grid().getByRole('button', { name: 'Próximo ano' }))
    expect(grid().getByText('2027')).toBeInTheDocument()
    expect(grid().queryByRole('button', { pressed: true })).not.toBeInTheDocument()
    expect(month('Março')).toBeEnabled()
    expect(month('Abril')).toBeDisabled()
    expect(month('Dezembro')).toBeDisabled()
    expect(grid().getByRole('button', { name: 'Próximo ano' })).toBeDisabled()
  })

  it('escolher outubro abre outubro', async () => {
    const { asked } = renderHoras()
    await screen.findByText('7h 10min')
    await click(/^Dezembro de 2026/)
    await userEvent.click(month('Outubro'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: /^Outubro de 2026/ })).toBeInTheDocument()
    await waitFor(() => expect(rows()).toEqual(['Cozinha20min100%']))
    expect(asked().slice(1)).toEqual(['?from=2026-10-01&to=2026-10-31'])
  })

  it('reaberta, começa no ano do mês da tela', async () => {
    renderHoras()
    await screen.findByText('7h 10min')
    await click(/^Dezembro de 2026/)
    await userEvent.click(grid().getByRole('button', { name: 'Próximo ano' }))
    await userEvent.click(month('Fevereiro'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await click(/^Fevereiro de 2027/)
    expect(grid().getByText('2027')).toBeInTheDocument()
    expect(grid().getAllByRole('button', { pressed: true }).map((b) => b.textContent)).toEqual(['Fevereiro'])
    await userEvent.click(grid().getByRole('button', { name: 'Ano anterior' }))
    await userEvent.click(grid().getByRole('button', { name: 'Ano anterior' }))
    expect(grid().getByText('2025')).toBeInTheDocument()
  })

  it('reaberta enquanto desce, também', async () => {
    renderHoras()
    await screen.findByText('7h 10min')
    await click(/^Dezembro de 2026/)
    await userEvent.click(grid().getByRole('button', { name: 'Ano anterior' }))
    await userEvent.click(screen.getByTestId('sheet-backdrop'))
    await click(/^Dezembro de 2026/)
    expect(grid().getByText('2026')).toBeInTheDocument()
  })
})
