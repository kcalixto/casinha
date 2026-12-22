import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TarefaForm from './TarefaForm'
import { UsersProvider } from '../lib/users'
import { CategoriesProvider } from '../lib/categories-provider'
import type { Category } from '../lib/categories'
import { categories, jsonResponse, mockApi, task, userA, users } from '../test-utils'

// terça, 15/12/2026, meio-dia em São Paulo
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-15T12:00:00-03:00'))
})
afterEach(() => {
  vi.useRealTimers()
})

function renderForm(path = '/tarefas/nova', cats: Category[] = categories) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <UsersProvider me={userA} initialUsers={users}>
        <CategoriesProvider initialCategories={cats}>
          <Routes>
            <Route path="/tarefas" element={<p>lista de tarefas</p>} />
            <Route path="/tarefas/nova" element={<TarefaForm />} />
            <Route path="/tarefas/:id" element={<TarefaForm />} />
            <Route path="/ajustes/categorias" element={<p>lista de categorias</p>} />
          </Routes>
        </CategoriesProvider>
      </UsersProvider>
    </MemoryRouter>,
  )
}

const pressed = (name: string | RegExp) => screen.getByRole('button', { name, pressed: true })
const btn = (name: string | RegExp) => screen.getByRole('button', { name })
const duration = () => screen.getByLabelText('Duração média em minutos')
const pick = (name: string) => userEvent.click(screen.getByRole('radio', { name }))

function saveOk() {
  return mockApi({ 'POST /tasks': (c) => jsonResponse(201, { task: { id: 'n', ...(c.body as object) } }) })
}

describe('TarefaForm, nova', () => {
  it('abre com os padrões', () => {
    renderForm()
    expect(screen.getByRole('heading', { name: 'Nova tarefa' })).toBeInTheDocument()
    expect(screen.getByLabelText('Nome da tarefa')).toHaveValue('')
    expect(duration()).toHaveValue('20')
    expect(pressed('Leve')).toBeInTheDocument()
    expect(pressed('Semanal')).toBeInTheDocument()
    expect(screen.getByText('1 semana')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^(Domingo|Segunda|Terça|Quarta|Quinta|Sexta|Sábado)$/, pressed: true })).toHaveLength(1)
    expect(pressed('Terça')).toBeInTheDocument()
    expect(pressed(/Pela data prevista/)).toBeInTheDocument()
    expect(pressed('Alternada')).toBeInTheDocument()
    expect(screen.getByText('Quem começa?')).toBeInTheDocument()
    expect(pressed(/Ana/)).toBeInTheDocument()
    expect(screen.getByText('Depois de cada vez feita, a próxima vai para quem não fez.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Excluir tarefa' })).not.toBeInTheDocument()
  })

  it('−/+ andam de 5 em 5 entre 5 e 120', async () => {
    renderForm()
    await userEvent.click(btn('Mais 5 minutos'))
    expect(duration()).toHaveValue('25')
    await userEvent.clear(duration())
    await userEvent.type(duration(), '118')
    await userEvent.click(btn('Mais 5 minutos'))
    expect(duration()).toHaveValue('120')
    await userEvent.click(btn('Mais 5 minutos'))
    expect(duration()).toHaveValue('120')
    await userEvent.clear(duration())
    await userEvent.type(duration(), '7')
    await userEvent.click(btn('Menos 5 minutos'))
    expect(duration()).toHaveValue('5')
    await userEvent.click(btn('Menos 5 minutos'))
    expect(duration()).toHaveValue('5')
  })

  it('aceita duração digitada de 1 a 120', async () => {
    const calls = saveOk()
    renderForm()
    await userEvent.type(screen.getByLabelText('Nome da tarefa'), 'Regar')
    for (const bad of ['0', '121', '']) {
      await userEvent.clear(duration())
      if (bad) await userEvent.type(duration(), bad)
      await userEvent.click(btn('Salvar tarefa'))
      expect(screen.getByText('A duração vai de 1 a 120 minutos.')).toBeInTheDocument()
      expect(calls).toHaveLength(0)
    }
    await userEvent.clear(duration())
    await userEvent.type(duration(), '7')
    await pick('Cozinha')
    await userEvent.click(btn('Salvar tarefa'))
    expect(await screen.findByText('lista de tarefas')).toBeInTheDocument()
    expect(calls[0].body).toMatchObject({ expected_duration: 7 })
  })

  it('mostra os campos de cada repetição', async () => {
    renderForm()
    await userEvent.click(btn('Diária'))
    expect(screen.queryByRole('button', { name: 'Terça' })).not.toBeInTheDocument()
    expect(screen.getByText('1 dia')).toBeInTheDocument()

    await userEvent.click(btn('Mensal'))
    expect(screen.getByText('No dia 15 de cada mês')).toBeInTheDocument()
    await userEvent.click(btn('Aumentar'))
    expect(screen.getByText('2 meses')).toBeInTheDocument()

    await userEvent.click(btn('Anual'))
    expect(screen.getByText('Em 15 de dezembro')).toBeInTheDocument()
    expect(screen.getByText('2 anos')).toBeInTheDocument()
  })

  it('contando a partir de feita, esconde dias e data', async () => {
    renderForm()
    await userEvent.click(btn(/A partir de quando foi feita/))
    expect(screen.queryByRole('button', { name: 'Terça' })).not.toBeInTheDocument()
    await userEvent.click(btn('Mensal'))
    expect(screen.queryByText('No dia 15 de cada mês')).not.toBeInTheDocument()
  })

  it('seletor de data define o dia do mês e a data do ano', async () => {
    const calls = saveOk()
    renderForm()
    await userEvent.type(screen.getByLabelText('Nome da tarefa'), 'Contas')
    await userEvent.click(btn('Mensal'))
    fireEvent.change(screen.getByLabelText('Escolher data'), { target: { value: '2026-12-03' } })
    expect(screen.getByText('No dia 3 de cada mês')).toBeInTheDocument()

    await userEvent.click(btn('Anual'))
    fireEvent.change(screen.getByLabelText('Escolher data'), { target: { value: '2028-02-29' } })
    expect(screen.getByText('Em 29 de fevereiro')).toBeInTheDocument()

    await pick('Cozinha')
    await userEvent.click(btn('Salvar tarefa'))
    await screen.findByText('lista de tarefas')
    expect(calls[0].body).toMatchObject({ freq: 'yearly', month_day: 29, month: 2 })
    expect(calls[0].body).not.toHaveProperty('weekdays')
  })

  it('envia o payload completo', async () => {
    const calls = saveOk()
    renderForm()
    await userEvent.type(screen.getByLabelText('Nome da tarefa'), '  Lavar a louça ')
    await userEvent.click(btn('Médio'))
    await userEvent.click(btn('Quinta'))
    await userEvent.click(btn('Fixa'))
    expect(screen.getByText('Quem?')).toBeInTheDocument()
    await userEvent.click(btn(/Bruno/))
    expect(screen.getByText('A tarefa aparece sempre no painel de Bruno.')).toBeInTheDocument()
    await pick('Lavanderia')
    await userEvent.click(btn('Salvar tarefa'))
    expect(await screen.findByText('lista de tarefas')).toBeInTheDocument()
    expect(calls).toEqual([
      {
        method: 'POST',
        path: '/tasks',
        query: '',
        body: {
          title: 'Lavar a louça',
          expected_duration: 20,
          effort: 'medium',
          freq: 'weekly',
          interval: 1,
          repeat_from: 'due',
          weekdays: [2, 4],
          assignee_mode: 'fixed',
          assignee: 'user-b',
          category_id: 'c2',
        },
      },
    ])
  })

  it('valida nome e dias antes de enviar', async () => {
    const calls = saveOk()
    renderForm()
    await userEvent.click(btn('Terça'))
    await userEvent.click(btn('Salvar tarefa'))
    expect(screen.getByText('Dê um nome à tarefa.')).toBeInTheDocument()
    expect(screen.getByText('Escolha pelo menos um dia.')).toBeInTheDocument()
    expect(screen.getByText('Escolha a categoria.')).toBeInTheDocument()
    expect(calls).toHaveLength(0)
  })

  it('mostra erros de campo do servidor', async () => {
    mockApi({
      'POST /tasks': () => jsonResponse(400, { error: 'dados inválidos', fields: { title: 'Use até 80 caracteres.' } }),
    })
    renderForm()
    await userEvent.type(screen.getByLabelText('Nome da tarefa'), 'x')
    await pick('Cozinha')
    await userEvent.click(btn('Salvar tarefa'))
    expect(await screen.findByText('Use até 80 caracteres.')).toBeInTheDocument()
  })
})

describe('TarefaForm, categoria', () => {
  it('mostra as categorias com o ladrilho, sem nenhuma marcada', () => {
    renderForm()
    const option = screen.getByRole('radio', { name: 'Cozinha' })
    expect(option).not.toBeChecked()
    expect(option.closest('label')?.querySelector('.category-tile svg')).toHaveClass('lucide-chef-hat')
  })

  it('sem categorias cadastradas, leva aos ajustes', async () => {
    renderForm('/tarefas/nova', [])
    expect(screen.getByText(/Nenhuma categoria cadastrada/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Cadastrar categoria' }))
    expect(screen.getByText('lista de categorias')).toBeInTheDocument()
  })
})

describe('TarefaForm, edição', () => {
  const existing = task({
    id: 't9',
    title: 'Limpar a geladeira',
    expected_duration: 60,
    effort: 'heavy',
    freq: 'monthly',
    interval: 1,
    month_day: 1,
    assignee_mode: 'alternating',
    assignee: 'user-b',
    category_id: 'c2',
  })

  it('carrega, salva com PUT e volta para a lista', async () => {
    const calls = mockApi({
      'GET /tasks/t9': () => jsonResponse(200, { task: existing }),
      'PUT /tasks/t9': (c) => jsonResponse(200, { task: { ...existing, ...(c.body as object) } }),
    })
    renderForm('/tarefas/t9')
    expect(screen.getByLabelText('Carregando')).toBeInTheDocument()
    expect(await screen.findByDisplayValue('Limpar a geladeira')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Editar tarefa' })).toBeInTheDocument()
    expect(duration()).toHaveValue('60')
    expect(pressed('Pesado')).toBeInTheDocument()
    expect(pressed('Mensal')).toBeInTheDocument()
    expect(screen.getByText('No dia 1 de cada mês')).toBeInTheDocument()
    expect(screen.getByText('De quem é a vez?')).toBeInTheDocument()
    expect(pressed(/Bruno/)).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Lavanderia' })).toBeChecked()

    await userEvent.click(btn('Mais 5 minutos'))
    await userEvent.click(btn('Salvar tarefa'))
    expect(await screen.findByText('lista de tarefas')).toBeInTheDocument()
    expect(calls[1]).toEqual({
      method: 'PUT',
      path: '/tasks/t9',
      query: '',
      body: {
        title: 'Limpar a geladeira',
        expected_duration: 65,
        effort: 'heavy',
        freq: 'monthly',
        interval: 1,
        repeat_from: 'due',
        month_day: 1,
        assignee_mode: 'alternating',
        assignee: 'user-b',
        category_id: 'c2',
      },
    })
  })

  it('tarefa antiga sem categoria exige escolher uma', async () => {
    const calls = mockApi({
      'GET /tasks/t9': () => jsonResponse(200, { task: { ...existing, category_id: undefined } }),
      'PUT /tasks/t9': (c) => jsonResponse(200, { task: { ...existing, ...(c.body as object) } }),
    })
    renderForm('/tarefas/t9')
    await screen.findByDisplayValue('Limpar a geladeira')
    expect(screen.queryAllByRole('radio', { checked: true })).toHaveLength(0)
    await userEvent.click(btn('Salvar tarefa'))
    expect(screen.getByText('Escolha a categoria.')).toBeInTheDocument()
    expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(0)
    await pick('Cozinha')
    await userEvent.click(btn('Salvar tarefa'))
    expect(await screen.findByText('lista de tarefas')).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ category_id: 'c1' })
  })

  it('excluir pede confirmação e chama DELETE', async () => {
    const calls = mockApi({
      'GET /tasks/t9': () => jsonResponse(200, { task: existing }),
      'DELETE /tasks/t9': () => new Response(null, { status: 204 }),
    })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    renderForm('/tarefas/t9')
    await screen.findByDisplayValue('Limpar a geladeira')

    await userEvent.click(btn('Excluir tarefa'))
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(0)

    await userEvent.click(btn('Excluir tarefa'))
    expect(await screen.findByText('lista de tarefas')).toBeInTheDocument()
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(1)
  })

  it('tarefa inexistente', async () => {
    mockApi({ 'GET /tasks/t9': () => jsonResponse(404, { error: 'tarefa não encontrada' }) })
    renderForm('/tarefas/t9')
    expect(await screen.findByText('Tarefa não encontrada.')).toBeInTheDocument()
  })
})
