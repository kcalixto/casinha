import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { UsersProvider } from '../lib/users'
import { CategoriesProvider } from '../lib/categories-provider'
import { saveSession } from '../lib/session'
import { categories, jsonResponse, mockApi, task, userA, users } from '../test-utils'
import ImprevistaSheet from './ImprevistaSheet'

const tasks = [
  task({ id: 't1', title: 'Lavar a louça', expected_duration: 25, effort: 'medium', category_id: 'c1' }),
  task({ id: 't2', title: 'Limpar o banheiro', expected_duration: 45, effort: 'heavy' }),
]

function setup(routes: Parameters<typeof mockApi>[0] = {}, doneBy = 'user-b') {
  saveSession({ token: 'tok', user: userA })
  const calls = mockApi({
    'GET /tasks': () => jsonResponse(200, { tasks }),
    'POST /unplanned': (c) => jsonResponse(201, { occurrence: { task_id: 'unplanned:u1', due_date: (c.body as { date: string }).date } }),
    ...routes,
  })
  const onSaved = vi.fn()
  const onClose = vi.fn()
  render(
    <MemoryRouter>
      <UsersProvider me={userA} initialUsers={users}>
        <CategoriesProvider initialCategories={categories}>
          <ImprevistaSheet doneBy={doneBy} today="2026-12-16" onSaved={onSaved} onClose={onClose} />
        </CategoriesProvider>
      </UsersProvider>
    </MemoryRouter>,
  )
  const dialog = screen.getByRole('dialog', { name: 'Tarefa imprevista' })
  return { calls, onSaved, onClose, dialog }
}

const minutes = () => screen.getByLabelText('Duração em minutos')
const category = (name: string) => screen.getByRole('radio', { name })

describe('ImprevistaSheet', () => {
  it('começa com hoje, 20 min, Leve e o dono do painel marcado', () => {
    const { dialog } = setup()
    expect(within(dialog).getByText('Hoje')).toBeInTheDocument()
    expect(screen.getByLabelText('Escolher a data')).toHaveAttribute('max', '2026-12-16')
    expect(minutes()).toHaveValue('20')
    expect(screen.getByRole('button', { name: 'Leve' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /Bruno/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /Ana/ })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryAllByRole('radio', { checked: true })).toHaveLength(0)
  })

  it('sugere as tarefas cadastradas e a escolhida preenche duração, esforço e categoria', async () => {
    setup()
    await userEvent.type(screen.getByLabelText('Nome'), 'lavar')
    const suggestion = await screen.findByRole('button', { name: 'Usar Lavar a louça' })
    expect(screen.queryByRole('button', { name: 'Usar Limpar o banheiro' })).not.toBeInTheDocument()
    await userEvent.click(suggestion)
    expect(screen.getByLabelText('Nome')).toHaveValue('Lavar a louça')
    expect(minutes()).toHaveValue('25')
    expect(screen.getByRole('button', { name: 'Médio' })).toHaveAttribute('aria-pressed', 'true')
    expect(category('Cozinha')).toBeChecked()
    expect(screen.queryByRole('button', { name: /^Usar / })).not.toBeInTheDocument()
  })

  it('a sugestão ignora acento e caixa', async () => {
    setup()
    await userEvent.type(screen.getByLabelText('Nome'), 'LOUCA')
    expect(await screen.findByRole('button', { name: 'Usar Lavar a louça' })).toBeInTheDocument()
  })

  it('duração vai até 240', async () => {
    setup()
    await userEvent.clear(minutes())
    await userEvent.type(minutes(), '238')
    await userEvent.click(screen.getByRole('button', { name: 'Mais 5 minutos' }))
    expect(minutes()).toHaveValue('240')
  })

  it('salva com o que foi escolhido', async () => {
    const { calls, onSaved } = setup()
    await userEvent.type(screen.getByLabelText('Nome'), '  Lavar o tapete ')
    await userEvent.click(screen.getByRole('button', { name: 'Mais 5 minutos' }))
    await userEvent.click(screen.getByRole('button', { name: 'Pesado' }))
    await userEvent.click(screen.getByRole('button', { name: /Ana/ }))
    const date = screen.getByLabelText('Escolher a data')
    await userEvent.clear(date)
    await userEvent.type(date, '2026-12-15')
    expect(screen.getByText('Ontem')).toBeInTheDocument()
    await userEvent.click(category('Lavanderia'))
    await userEvent.click(screen.getByRole('button', { name: 'Registrar' }))
    const body = { title: 'Lavar o tapete', date: '2026-12-15', duration: 25, effort: 'heavy', done_by: 'user-a', category_id: 'c2' }
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual(body))
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ task_id: 'unplanned:u1' }), body)
  })

  it('sem nome não envia', async () => {
    const { calls } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Registrar' }))
    expect(screen.getByText('Dê um nome à tarefa.')).toBeInTheDocument()
    expect(screen.getByText('Escolha a categoria.')).toBeInTheDocument()
    expect(calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('mostra os erros do servidor por campo', async () => {
    const { onSaved } = setup({ 'POST /unplanned': () => jsonResponse(400, { error: 'dados inválidos', fields: { date: 'A data não pode ser no futuro.' } }) })
    await userEvent.type(screen.getByLabelText('Nome'), 'Tapete')
    await userEvent.click(category('Cozinha'))
    await userEvent.click(screen.getByRole('button', { name: 'Registrar' }))
    expect(await screen.findByText('A data não pode ser no futuro.')).toBeInTheDocument()
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('sem as tarefas, o nome continua livre', async () => {
    const { onSaved } = setup({ 'GET /tasks': () => jsonResponse(500, {}) })
    await userEvent.type(screen.getByLabelText('Nome'), 'Lavar')
    expect(screen.queryByRole('button', { name: /^Usar / })).not.toBeInTheDocument()
    await userEvent.click(category('Cozinha'))
    await userEvent.click(screen.getByRole('button', { name: 'Registrar' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
  })
})
