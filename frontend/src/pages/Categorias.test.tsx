import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import Categorias from './Categorias'
import { CategoriesProvider } from '../lib/categories-provider'
import { categories } from '../test-utils'

function renderList(list = categories) {
  render(
    <MemoryRouter initialEntries={['/ajustes/categorias']}>
      <CategoriesProvider initialCategories={list}>
        <Routes>
          <Route path="/ajustes" element={<p>ajustes</p>} />
          <Route path="/ajustes/categorias" element={<Categorias />} />
          <Route path="/ajustes/categorias/nova" element={<p>nova categoria</p>} />
          <Route path="/ajustes/categorias/:id" element={<p>editar categoria</p>} />
        </Routes>
      </CategoriesProvider>
    </MemoryRouter>,
  )
}

describe('Categorias', () => {
  it('lista as categorias com o ladrilho e leva à edição', async () => {
    renderList()
    expect(screen.getByRole('heading', { name: 'Categorias' })).toBeInTheDocument()
    const rows = screen.getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual(['Cozinha', 'Lavanderia'])
    expect(within(rows[0]).getByRole('link').querySelector('.category-tile svg')).toHaveClass('lucide-chef-hat')
    await userEvent.click(screen.getByRole('link', { name: 'Cozinha' }))
    expect(screen.getByText('editar categoria')).toBeInTheDocument()
  })

  it('leva à nova categoria e volta para os ajustes', async () => {
    renderList()
    await userEvent.click(screen.getByRole('link', { name: 'Nova categoria' }))
    expect(screen.getByText('nova categoria')).toBeInTheDocument()
  })

  it('sem categorias explica para que servem', async () => {
    renderList([])
    expect(screen.getByText(/Nenhuma categoria ainda/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Voltar' }))
    expect(screen.getByText('ajustes')).toBeInTheDocument()
  })
})
