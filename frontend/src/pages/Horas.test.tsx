import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Horas from './Horas'
import { UsersProvider } from '../lib/users'
import { saveSession } from '../lib/session'
import { jsonResponse, mockApi, userA, users, type ApiCall } from '../test-utils'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-16T15:00:00Z'))
})
afterEach(() => vi.useRealTimers())

const params = (c: ApiCall) => new URLSearchParams(c.query)

function renderHoras(handler?: (c: ApiCall) => Response) {
  saveSession({ token: 'tok', user: userA })
  const calls = mockApi({
    'GET /hours':
      handler ??
      ((c) => {
        const from = params(c).get('from')
        const totals =
          from === '2026-12-14'
            ? [
                { user: 'user-a', minutes: 205, count: 11, forecast_minutes: 120, forecast_count: 4 },
                { user: 'user-b', minutes: 230, count: 9 },
              ]
            : from === '2026-12-21'
              ? [
                  { user: 'user-a', minutes: 0, count: 0, forecast_minutes: 180, forecast_count: 9 },
                  { user: 'user-b', minutes: 0, count: 0, forecast_minutes: 95, forecast_count: 5 },
                ]
              : [
                  { user: 'user-a', minutes: 60, count: 1 },
                  { user: 'user-b', minutes: 0, count: 0 },
                ]
        return jsonResponse(200, { from, to: params(c).get('to'), totals })
      }),
  })
  render(
    <MemoryRouter>
      <UsersProvider me={userA} initialUsers={users}>
        <Horas />
      </UsersProvider>
    </MemoryRouter>,
  )
  return calls
}

const card = (name: string) => screen.getByRole('region', { name })

describe('Horas', () => {
  it('semana atual: o feito em destaque e o previsto da semana (feito + previsto)', async () => {
    const calls = renderHoras()
    expect(screen.getByRole('heading', { name: 'Horas' })).toBeInTheDocument()
    expect(screen.getByText('14 a 20 de dezembro')).toBeInTheDocument()
    expect(await within(card(users[0].name)).findByText('3h 25min')).toBeInTheDocument()
    expect(within(card(users[0].name)).getByText('11 tarefas feitas')).toBeInTheDocument()
    expect(within(card(users[0].name)).getByText('previsto na semana: 5h 25min')).toBeInTheDocument()
    expect(within(card(users[1].name)).getByText('3h 50min')).toBeInTheDocument()
    expect(within(card(users[1].name)).getByText('9 tarefas feitas')).toBeInTheDocument()
    expect(within(card(users[1].name)).getByText('previsto na semana: 3h 50min')).toBeInTheDocument()
    expect(params(calls[0]).get('from')).toBe('2026-12-14')
    expect(params(calls[0]).get('to')).toBe('2026-12-20')
    expect(params(calls[0]).get('forecast')).toBe('1')
    expect(screen.getByText(/Soma o tempo de cada tarefa feita. Tarefas puladas não contam./)).toBeInTheDocument()
  })

  it('mostra skeleton enquanto carrega', () => {
    renderHoras(() => new Promise<Response>(() => {}) as unknown as Response)
    expect(screen.getByRole('status', { name: 'Carregando' })).toBeInTheDocument()
  })

  it('‹ volta uma semana, como sempre foi (sem previsto)', async () => {
    const calls = renderHoras()
    await screen.findByText('3h 25min')
    await userEvent.click(screen.getByRole('button', { name: 'Período anterior' }))
    expect(screen.getByText('7 a 13 de dezembro')).toBeInTheDocument()
    expect(await within(card(users[0].name)).findByText('1h')).toBeInTheDocument()
    expect(within(card(users[1].name)).getByText('Nenhuma tarefa feita')).toBeInTheDocument()
    expect(screen.queryByText(/previsto/)).not.toBeInTheDocument()
    const last = params(calls[calls.length - 1])
    expect([last.get('from'), last.has('forecast')]).toEqual(['2026-12-07', false])
  })

  it('› avança: o período futuro mostra só o previsto', async () => {
    const calls = renderHoras()
    await screen.findByText('3h 25min')
    await userEvent.click(screen.getByRole('button', { name: 'Próximo período' }))
    expect(screen.getByText('21 a 27 de dezembro')).toBeInTheDocument()
    expect(await within(card(users[0].name)).findByText('3h')).toBeInTheDocument()
    expect(within(card(users[0].name)).getByText('previsto · 9 tarefas')).toBeInTheDocument()
    expect(within(card(users[1].name)).getByText('1h 35min')).toBeInTheDocument()
    expect(within(card(users[1].name)).getByText('previsto · 5 tarefas')).toBeInTheDocument()
    expect(screen.queryByText(/tarefas feitas/)).not.toBeInTheDocument()
    expect(params(calls[calls.length - 1]).get('forecast')).toBe('1')
  })

  it('no Mês, › para no 3º mês depois do atual', async () => {
    renderHoras()
    await screen.findByText('3h 25min')
    await userEvent.click(screen.getByRole('button', { name: 'Mês' }))
    const next = screen.getByRole('button', { name: 'Próximo período' })
    for (let i = 0; i < 3; i++) await userEvent.click(next)
    expect(screen.getByText('Março de 2027')).toBeInTheDocument()
    expect(next).toBeDisabled()
  })

  it('Mês busca o mês inteiro', async () => {
    const calls = renderHoras()
    await screen.findByText('3h 25min')
    await userEvent.click(screen.getByRole('button', { name: 'Mês' }))
    expect(screen.getByRole('button', { name: 'Mês' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Dezembro de 2026')).toBeInTheDocument()
    await within(card(users[0].name)).findByText('1h')
    const last = params(calls[calls.length - 1])
    expect([last.get('from'), last.get('to')]).toEqual(['2026-12-01', '2026-12-31'])
  })

  it('erro com tentar de novo', async () => {
    let fail = true
    renderHoras((c) => {
      if (fail) return jsonResponse(500, { error: 'x' })
      return jsonResponse(200, { from: params(c).get('from'), to: params(c).get('to'), totals: [{ user: 'user-a', minutes: 45, count: 2 }, { user: 'user-b', minutes: 0, count: 0 }] })
    })
    expect(await screen.findByText('Não deu para carregar as horas.')).toBeInTheDocument()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await within(card(users[0].name)).findByText('45min')).toBeInTheDocument()
  })
})
