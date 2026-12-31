import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import Tarefas from './Tarefas'
import { UsersProvider } from '../lib/users'
import { CategoriesProvider } from '../lib/categories-provider'
import { categories, jsonResponse, mockApi, task, userA, users } from '../test-utils'

function renderTarefas() {
  render(
    <MemoryRouter initialEntries={['/tarefas']}>
      <UsersProvider me={userA} initialUsers={users}>
        <CategoriesProvider initialCategories={categories}>
          <Routes>
            <Route path="/tarefas" element={<Tarefas />} />
            <Route path="/tarefas/nova" element={<p>form nova</p>} />
            <Route path="/tarefas/:id" element={<p>form edição</p>} />
          </Routes>
        </CategoriesProvider>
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
    expect(screen.queryByRole('button')).not.toBeInTheDocument() // nada a filtrar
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

  it('mostra o ladrilho e o nome da categoria na linha', async () => {
    mockApi({ 'GET /tasks': () => jsonResponse(200, { tasks: [task({ category_id: 'c1' }), task({ id: 't2', title: 'Varrer' })] }) })
    renderTarefas()
    const louca = (await screen.findByText('Lavar a louça')).closest('a')!
    expect(louca.querySelector('.category-tile svg')).toHaveClass('lucide-chef-hat')
    expect(within(louca).getByText(/^Cozinha · /)).toBeInTheDocument()
    const varrer = screen.getByText('Varrer').closest('a')!
    expect(varrer.querySelector('.category-tile')).toBeNull()
  })

  describe('filtros', () => {
    const four = [
      task({ id: 't1', title: 'Lavar a louça', category_id: 'c1', repeat_from: 'due', assignee_mode: 'alternating' }),
      task({ id: 't2', title: 'Regar as plantas', repeat_from: 'due', assignee_mode: 'fixed' }),
      task({ id: 't3', title: 'Trocar o filtro', category_id: 'c1', repeat_from: 'completion', assignee_mode: 'fixed' }),
      task({ id: 't4', title: 'Lavar roupa', category_id: 'c2', repeat_from: 'completion', assignee_mode: 'alternating' }),
    ]
    const titles = () => screen.queryAllByRole('listitem').map((li) => li.querySelector('.task-row-title')?.textContent)
    const chip = (name: string | RegExp) => screen.getByRole('button', { name })
    const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    async function renderList(tasks = four) {
      const calls = mockApi({ 'GET /tasks': () => jsonResponse(200, { tasks }), 'GET /categories': () => jsonResponse(200, { categories }) })
      renderTarefas()
      await screen.findByText(tasks[0].title)
      return calls
    }
    /** abre a folha pelo chip e toca numa opção */
    async function choose(name: string | RegExp, option: string) {
      await userEvent.click(chip(name))
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: option }))
      await closed()
    }
    async function markCategories(...names: string[]) {
      await userEvent.click(chip(/^Categoria/))
      for (const name of names) await userEvent.click(screen.getByRole('checkbox', { name }))
      await userEvent.click(screen.getByRole('button', { name: 'Aplicar' }))
      await closed()
    }

    it('repetição e tipo: uma opção cada, que vale no toque e soma', async () => {
      await renderList()
      expect(screen.getByText('4 tarefas da casa')).toBeInTheDocument()

      await userEvent.click(chip('Tipo'))
      const sheet = within(screen.getByRole('dialog', { name: 'Tipo' }))
      expect(sheet.getAllByRole('button').map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
        ['Todos', 'true'],
        ['Fixa', 'false'],
        ['Alternada', 'false'],
      ])
      await userEvent.click(sheet.getByRole('button', { name: 'Fixa' }))
      await closed()
      expect(titles()).toEqual(['Regar as plantas', 'Trocar o filtro'])
      expect(screen.getByText('2 de 4 tarefas')).toBeInTheDocument()
      expect(chip('Tipo: Fixa')).toHaveTextContent(/^Fixa$/)

      await userEvent.click(chip('Repetição'))
      expect(within(screen.getByRole('dialog', { name: 'Repetição' })).getAllByRole('button').map((b) => b.textContent)).toEqual([
        'Todas',
        'Data prevista',
        'A partir de quando feita',
      ])
      await userEvent.click(screen.getByRole('button', { name: 'A partir de quando feita' }))
      await closed()
      expect(titles()).toEqual(['Trocar o filtro'])
      expect(screen.getByText('1 de 4 tarefas')).toBeInTheDocument()

      await choose('Tipo: Fixa', 'Todos')
      expect(chip('Tipo')).toHaveTextContent(/^Tipo$/)
      expect(titles()).toEqual(['Lavar roupa', 'Trocar o filtro'])
    })

    it('uma ou mais categorias', async () => {
      const calls = await renderList()
      await markCategories('Cozinha', 'Lavanderia')
      expect(chip('2 categorias')).toBeInTheDocument()
      expect(titles()).toEqual(['Lavar a louça', 'Lavar roupa', 'Trocar o filtro'])
      expect(screen.getByText('3 de 4 tarefas')).toBeInTheDocument()
      // filtra o que já está na tela, sem buscar de novo
      expect(calls.filter((c) => c.path === '/tasks')).toHaveLength(1)
    })

    it('a folha de categorias mostra também as que não têm tarefa', async () => {
      await renderList([four[0]])
      await userEvent.click(chip('Categoria'))
      expect(screen.getAllByRole('checkbox').map((c) => c.closest('label')?.textContent)).toEqual(['Cozinha', 'Lavanderia', 'Sem categoria'])
    })

    it('sem resultado, "Limpar filtros" volta a mostrar todas', async () => {
      await renderList()
      await markCategories('Cozinha')
      await choose('Repetição', 'Data prevista')
      await choose('Tipo', 'Fixa')
      expect(titles()).toEqual([])
      expect(screen.getByText('Nenhuma tarefa com esses filtros.')).toBeInTheDocument()
      expect(screen.getByText('0 de 4 tarefas')).toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }))
      expect(titles()).toHaveLength(4)
      expect(screen.getByText('4 tarefas da casa')).toBeInTheDocument()
      for (const name of ['Categoria', 'Repetição', 'Tipo']) expect(chip(name)).toBeInTheDocument()
    })
  })
})
