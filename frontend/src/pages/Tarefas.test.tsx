import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import Tarefas from './Tarefas'
import { UsersProvider } from '../lib/users'
import { jsonResponse, mockApi, task, userA, users } from '../test-utils'

function renderTarefas() {
  render(
    <MemoryRouter initialEntries={['/tarefas']}>
      <UsersProvider me={userA} initialUsers={users}>
        <Routes>
          <Route path="/tarefas" element={<Tarefas />} />
          <Route path="/tarefas/nova" element={<p>form nova</p>} />
          <Route path="/tarefas/:id" element={<p>form edição</p>} />
        </Routes>
      </UsersProvider>
    </MemoryRouter>,
  )
}

describe('Tarefas', () => {
  it('mostra skeleton enquanto carrega', async () => {
    mockApi({ 'GET /tasks': () => jsonResponse(200, { tasks: [task({})] }) })
    renderTarefas()
    expect(screen.getByLabelText('Carregando')).toBeInTheDocument()
    expect(await screen.findByText('Lavar a louça')).toBeInTheDocument()
    expect(screen.queryByLabelText('Carregando')).not.toBeInTheDocument()
  })

  it('lista em ordem alfabética com detalhe e responsável', async () => {
    mockApi({
      'GET /tasks': () =>
        jsonResponse(200, {
          tasks: [
            task({ id: 't2', title: 'Tirar o lixo', freq: 'weekly', weekdays: [1, 3, 5], expected_duration: 5, assignee_mode: 'fixed', assignee: 'user-b' }),
            task({ id: 't1', title: 'Aspirar a sala' }),
          ],
        }),
    })
    renderTarefas()
    expect(await screen.findByText('2 tarefas da casa')).toBeInTheDocument()
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Aspirar a sala')
    expect(items[1]).toHaveTextContent('Tirar o lixo')

    const alt = within(items[0])
    expect(alt.getByText('Todo dia · 20 min')).toBeInTheDocument()
    expect(alt.getByText('vez')).toBeInTheDocument()
    expect(alt.getByText('A')).toHaveStyle({ background: '#3B6FB6' })

    const fixed = within(items[1])
    expect(fixed.getByText('Seg, qua, sex · 5 min')).toBeInTheDocument()
    expect(fixed.queryByText('vez')).not.toBeInTheDocument()
    expect(fixed.getByText('B')).toHaveStyle({ background: '#B4492A' })
  })

  it('singular com uma tarefa e abre a edição ao tocar', async () => {
    mockApi({ 'GET /tasks': () => jsonResponse(200, { tasks: [task({ id: 'abc' })] }) })
    renderTarefas()
    expect(await screen.findByText('1 tarefa da casa')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: /Lavar a louça/ }))
    expect(screen.getByText('form edição')).toBeInTheDocument()
  })

  it('estado vazio e botão de nova tarefa', async () => {
    mockApi({ 'GET /tasks': () => jsonResponse(200, { tasks: [] }) })
    renderTarefas()
    expect(await screen.findByText('Nenhuma tarefa ainda.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Nova tarefa' }))
    expect(screen.getByText('form nova')).toBeInTheDocument()
  })

  it('erro com tentar de novo', async () => {
    let calls = 0
    mockApi({
      'GET /tasks': () => (++calls === 1 ? jsonResponse(500, { error: 'x' }) : jsonResponse(200, { tasks: [task({})] })),
    })
    renderTarefas()
    expect(await screen.findByText('Não deu para carregar as tarefas.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('Lavar a louça')).toBeInTheDocument()
  })
})
