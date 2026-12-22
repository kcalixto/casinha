import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import CategoriaForm from './CategoriaForm'
import { CategoriesProvider } from '../lib/categories-provider'
import { catKitchen, catLaundry, categories, jsonResponse, mockApi } from '../test-utils'

function renderForm(path = '/ajustes/categorias/nova') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <CategoriesProvider initialCategories={categories}>
        <Routes>
          <Route path="/ajustes/categorias" element={<p>lista de categorias</p>} />
          <Route path="/ajustes/categorias/nova" element={<CategoriaForm />} />
          <Route path="/ajustes/categorias/:id" element={<CategoriaForm />} />
        </Routes>
      </CategoriesProvider>
    </MemoryRouter>,
  )
}

const radio = (name: string) => screen.getByRole('radio', { name })
const preview = () => document.querySelector('.category-preview .category-tile') as HTMLElement

describe('CategoriaForm, nova', () => {
  it('começa na primeira cor e no primeiro ícone, com preview ao vivo', async () => {
    renderForm()
    expect(screen.getByRole('heading', { name: 'Nova categoria' })).toBeInTheDocument()
    expect(radio('Azul')).toBeChecked()
    expect(radio('Casa')).toBeChecked()
    expect(screen.getAllByRole('radio', { checked: true })).toHaveLength(2)
    expect(preview().style.width).toBe('56px')
    expect(preview().querySelector('svg')).toHaveClass('lucide-house')

    await userEvent.type(screen.getByLabelText('Nome'), 'Jardim')
    await userEvent.click(radio('Verde'))
    await userEvent.click(radio('Plantas'))
    expect(screen.getByText('Jardim', { selector: '.category-preview-name' })).toBeInTheDocument()
    expect(preview().style.color).toBe('rgb(47, 158, 110)')
    expect(preview().querySelector('svg')).toHaveClass('lucide-sprout')
    // a opção marcada fica na cor escolhida
    expect((radio('Plantas').closest('label') as HTMLElement).style.borderColor).toBe('rgb(47, 158, 110)')
  })

  it('salva, recarrega a lista e volta', async () => {
    const calls = mockApi({
      'POST /categories': (c) => jsonResponse(201, { category: { id: 'c3', ...(c.body as object) } }),
      'GET /categories': () => jsonResponse(200, { categories }),
    })
    renderForm()
    await userEvent.type(screen.getByLabelText('Nome'), ' Jardim ')
    await userEvent.click(radio('Verde'))
    await userEvent.click(radio('Plantas'))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar categoria' }))
    expect(await screen.findByText('lista de categorias')).toBeInTheDocument()
    expect(calls[0]).toMatchObject({ method: 'POST', body: { name: 'Jardim', color: '#2F9E6E', icon: 'sprout' } })
    expect(calls.some((c) => c.method === 'GET' && c.path === '/categories')).toBe(true)
  })

  it('nome vazio não envia; erro do back aparece no campo', async () => {
    const calls = mockApi({
      'POST /categories': () => jsonResponse(400, { error: 'dados inválidos', fields: { name: 'Já existe uma categoria com esse nome.' } }),
    })
    renderForm()
    await userEvent.click(screen.getByRole('button', { name: 'Salvar categoria' }))
    expect(screen.getByText('Dê um nome à categoria.')).toBeInTheDocument()
    expect(calls).toHaveLength(0)
    await userEvent.type(screen.getByLabelText('Nome'), 'cozinha')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar categoria' }))
    expect(await screen.findByText('Já existe uma categoria com esse nome.')).toBeInTheDocument()
  })
})

describe('CategoriaForm, edição', () => {
  it('abre com os valores dela e, vazia, deixa excluir', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const calls = mockApi({
      'GET /categories/c1': () => jsonResponse(200, { category: catKitchen, in_use: 0 }),
      'DELETE /categories/c1': () => new Response(null, { status: 204 }),
      'GET /categories': () => jsonResponse(200, { categories: [catLaundry] }),
    })
    renderForm('/ajustes/categorias/c1')
    expect(await screen.findByRole('heading', { name: 'Editar categoria' })).toBeInTheDocument()
    expect(screen.getByLabelText('Nome')).toHaveValue('Cozinha')
    expect(radio('Verde')).toBeChecked()
    expect(radio('Cozinha')).toBeChecked()
    expect(screen.queryByRole('button', { name: /Mover tudo/ })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Excluir categoria' }))
    expect(await screen.findByText('lista de categorias')).toBeInTheDocument()
    expect(calls.some((c) => c.method === 'DELETE' && c.path === '/categories/c1')).toBe(true)
  })

  it('em uso: move tudo para outra e depois deixa excluir', async () => {
    let inUse = 3
    const calls = mockApi({
      'GET /categories/c1': () => jsonResponse(200, { category: catKitchen, in_use: inUse }),
      'POST /categories/c1/move': () => {
        inUse = 0
        return jsonResponse(200, { moved: 3 })
      },
      'GET /categories': () => jsonResponse(200, { categories }),
    })
    renderForm('/ajustes/categorias/c1')
    expect(await screen.findByText('3 tarefas usam esta categoria. Mova tudo para outra antes de excluir.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Excluir categoria' })).not.toBeInTheDocument()

    const select = screen.getByLabelText('Mover para')
    expect(Array.from((select as HTMLSelectElement).options).map((o) => o.text)).toEqual(['Lavanderia'])
    await userEvent.click(screen.getByRole('button', { name: 'Mover tudo para Lavanderia' }))

    expect(await screen.findByRole('button', { name: 'Excluir categoria' })).toBeInTheDocument()
    expect(calls.find((c) => c.path === '/categories/c1/move')?.body).toEqual({ to: 'c2' })
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('3 tarefas foram para Lavanderia.'))
  })

  it('em uso e sem outra categoria: pede para criar uma', async () => {
    mockApi({ 'GET /categories/c1': () => jsonResponse(200, { category: catKitchen, in_use: 1 }) })
    render(
      <MemoryRouter initialEntries={['/ajustes/categorias/c1']}>
        <CategoriesProvider initialCategories={[catKitchen]}>
          <Routes>
            <Route path="/ajustes/categorias/:id" element={<CategoriaForm />} />
          </Routes>
        </CategoriesProvider>
      </MemoryRouter>,
    )
    expect(await screen.findByText('1 tarefa usa esta categoria. Mova tudo para outra antes de excluir.')).toBeInTheDocument()
    expect(screen.getByText('Crie outra categoria para mover as tarefas.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Mover para')).not.toBeInTheDocument()
  })

  it('categoria inexistente', async () => {
    mockApi({ 'GET /categories/x': () => jsonResponse(404, { error: 'categoria não encontrada' }) })
    renderForm('/ajustes/categorias/x')
    expect(await screen.findByText('Categoria não encontrada.')).toBeInTheDocument()
  })
})
