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

function setup(routes: Parameters<typeof mockApi>[0] = {}, date = '2026-12-16') {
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
          <ImprevistaSheet assignee="user-b" date={date} today="2026-12-16" onSaved={onSaved} onClose={onClose} />
        </CategoriesProvider>
      </UsersProvider>
    </MemoryRouter>,
  )
  const dialog = screen.getByRole('dialog', { name: 'Tarefa imprevista' })
  return { calls, onSaved, onClose, dialog }
}

const minutes = () => screen.getByLabelText('Duração em minutos')
const category = (name: string) => screen.getByRole('radio', { name })
async function pickDate(date: string) {
  const input = screen.getByLabelText('Escolher a data')
  await userEvent.clear(input)
  await userEvent.type(input, date)
}

describe('ImprevistaSheet', () => {
  it('começa com hoje, 20 min, Leve e o dono do painel marcado', () => {
    const { dialog } = setup()
    expect(dialog).toHaveTextContent('Algo que não está na lista. Fica pendente até alguém fazer.')
    expect(within(dialog).getByText('Hoje')).toBeInTheDocument()
    expect(within(dialog).getByText('Quanto tempo leva')).toBeInTheDocument()
    expect(within(dialog).getByText('Quem faz')).toBeInTheDocument()
    expect(minutes()).toHaveValue('20')
    expect(screen.getByRole('button', { name: 'Leve' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /Bruno/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /Ana/ })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryAllByRole('radio', { checked: true })).toHaveLength(0)
  })

  it('aberta num dia futuro, começa nele', () => {
    const { dialog } = setup({}, '2026-12-19')
    expect(within(dialog).getByText('Sábado, 19/12')).toBeInTheDocument()
    expect(screen.getByLabelText('Escolher a data')).toHaveValue('2026-12-19')
  })

  it('a data vai de hoje ao fim da janela', async () => {
    const { calls } = setup()
    const date = screen.getByLabelText('Escolher a data')
    expect(date).toHaveAttribute('min', '2026-12-16')
    expect(date).toHaveAttribute('max', '2027-03-31')
    await userEvent.type(screen.getByLabelText('Nome'), 'Lavar o tapete')
    await userEvent.click(category('Cozinha'))
    for (const [value, error] of [
      ['2026-12-15', 'A data não pode ser no passado.'],
      ['2027-04-01', 'A data vai até 31/03/2027.'],
    ]) {
      await pickDate(value)
      await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
      expect(screen.getByText(error)).toBeInTheDocument()
    }
    expect(calls.some((c) => c.method === 'POST')).toBe(false)
    await pickDate('2027-03-31')
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true))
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
    await pickDate('2026-12-17')
    expect(screen.getByText('Amanhã')).toBeInTheDocument()
    await userEvent.click(category('Lavanderia'))
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    const body = { title: 'Lavar o tapete', date: '2026-12-17', duration: 25, effort: 'heavy', assignee: 'user-a', category_id: 'c2' }
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual(body))
    expect(onSaved).toHaveBeenCalledWith(body)
  })

  it('sem nome não envia', async () => {
    const { calls } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    expect(screen.getByText('Dê um nome à tarefa.')).toBeInTheDocument()
    expect(screen.getByText('Escolha a categoria.')).toBeInTheDocument()
    expect(calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('mostra os erros do servidor por campo', async () => {
    const fields = { date: 'A data não pode ser no passado.', assignee: 'Escolha quem faz.' }
    const { onSaved } = setup({ 'POST /unplanned': () => jsonResponse(400, { error: 'dados inválidos', fields }) })
    await userEvent.type(screen.getByLabelText('Nome'), 'Tapete')
    await userEvent.click(category('Cozinha'))
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    const fieldOf = (title: string) => screen.getByText(title).closest('.imprevista-field')
    expect((await screen.findByText(fields.date)).closest('.imprevista-field')).toBe(fieldOf('Quando'))
    expect(screen.getByText(fields.assignee).closest('.imprevista-field')).toBe(fieldOf('Quem faz'))
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('falha ao adicionar mantém a folha para tentar de novo', async () => {
    let fail = true
    const { onSaved } = setup({ 'POST /unplanned': () => (fail ? jsonResponse(500, {}) : jsonResponse(201, { occurrence: {} })) })
    await userEvent.type(screen.getByLabelText('Nome'), 'Tapete')
    await userEvent.click(category('Cozinha'))
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    expect(await screen.findByText('Não deu para adicionar. Tente de novo.')).toBeInTheDocument()
    expect(onSaved).not.toHaveBeenCalled()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
  })

  it('sem as tarefas, o nome continua livre', async () => {
    const { onSaved } = setup({ 'GET /tasks': () => jsonResponse(500, {}) })
    await userEvent.type(screen.getByLabelText('Nome'), 'Lavar')
    expect(screen.queryByRole('button', { name: /^Usar / })).not.toBeInTheDocument()
    await userEvent.click(category('Cozinha'))
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
  })
})
