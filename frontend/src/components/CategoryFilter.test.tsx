import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import CategoryFilter from './CategoryFilter'
import type { Category } from '../lib/categories'
import { CategoriesProvider } from '../lib/categories-provider'
import { catKitchen, categories, jsonResponse, mockApi } from '../test-utils'

/** `known` = as que o app já tinha; `registered` = as que o GET /categories devolve agora */
function renderFilter(initial: string[] = [], registered: Category[] = categories, known = registered) {
  mockApi({ 'GET /categories': () => jsonResponse(200, { categories: registered }) })
  const onChange = vi.fn()
  function Screen() {
    const [value, setValue] = useState(initial)
    return (
      <CategoryFilter
        value={value}
        onChange={(ids) => {
          onChange(ids)
          setValue(ids)
        }}
      />
    )
  }
  render(
    <CategoriesProvider initialCategories={known}>
      <Screen />
    </CategoriesProvider>,
  )
  return onChange
}

/** o chip é o único botão enquanto a folha está fechada */
const chip = () => screen.getByRole('button')
const box = (name: string) => screen.getByRole('checkbox', { name })
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

describe('CategoryFilter', () => {
  it('sem categoria cadastrada, não aparece', () => {
    renderFilter([], [])
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('ao entrar na tela, busca as categorias de novo: a do outro aparelho aparece', async () => {
    renderFilter([], categories, [catKitchen])
    await userEvent.click(chip())
    expect(await screen.findByRole('checkbox', { name: 'Lavanderia' })).toBeInTheDocument()
  })

  it('o chip mostra o que está valendo', () => {
    mockApi({ 'GET /categories': () => jsonResponse(200, { categories }) })
    const { rerender } = render(<div />)
    const show = (value: string[]) =>
      rerender(
        <CategoriesProvider initialCategories={categories}>
          <CategoryFilter value={value} onChange={() => {}} />
        </CategoriesProvider>,
      )
    show([])
    expect(chip()).toHaveTextContent(/^Categoria$/)
    expect(chip().querySelector('.category-tile')).toBeNull()
    show(['c1'])
    expect(chip()).toHaveTextContent(/^Cozinha$/)
    expect(chip()).toHaveAccessibleName('Categoria: Cozinha')
    expect(chip().querySelector('.category-tile svg')).toHaveClass('lucide-chef-hat')
    show(['-'])
    expect(chip()).toHaveTextContent(/^Sem categoria$/)
    show(['excluída'])
    expect(chip()).toHaveTextContent(/^1 categoria$/)
    show(['c1', '-'])
    expect(chip()).toHaveTextContent(/^2 categorias$/)
    expect(chip().querySelector('.category-tile')).toBeNull()
  })

  it('marca várias e só filtra ao aplicar', async () => {
    const onChange = renderFilter()
    await userEvent.click(chip())
    const sheet = screen.getByRole('dialog', { name: 'Filtrar por categoria' })
    expect(within(sheet).getAllByRole('checkbox').map((b) => b.closest('label')!.textContent)).toEqual(['Cozinha', 'Lavanderia', 'Sem categoria'])
    await userEvent.click(box('Lavanderia'))
    await userEvent.click(box('Sem categoria'))
    await userEvent.click(box('Cozinha'))
    await userEvent.click(box('Sem categoria'))
    expect(box('Cozinha')).toBeChecked()
    expect(box('Lavanderia')).toBeChecked()
    expect(box('Sem categoria')).not.toBeChecked()
    expect(onChange).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar' }))
    expect(onChange.mock.calls).toEqual([[['c1', 'c2']]]) // na ordem da lista, não na do toque
    await closed()
    expect(chip()).toHaveTextContent('2 categorias')
  })

  it('Limpar desmarca tudo, e também só vale ao aplicar', async () => {
    const onChange = renderFilter(['c1', '-'])
    await userEvent.click(chip())
    expect(box('Cozinha')).toBeChecked()
    expect(box('Lavanderia')).not.toBeChecked()
    expect(box('Sem categoria')).toBeChecked()
    await userEvent.click(screen.getByRole('button', { name: 'Limpar' }))
    for (const b of screen.getAllByRole('checkbox')) expect(b).not.toBeChecked()
    expect(onChange).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar' }))
    expect(onChange.mock.calls).toEqual([[[]]])
    await closed()
    expect(chip()).toHaveTextContent('Categoria')
  })

  it('fechar sem aplicar não muda nada', async () => {
    const onChange = renderFilter(['c1'])
    await userEvent.click(chip())
    await userEvent.click(box('Lavanderia'))
    await userEvent.click(screen.getByTestId('sheet-backdrop'))
    await closed()
    expect(onChange).not.toHaveBeenCalled()
    await userEvent.click(chip())
    expect(box('Cozinha')).toBeChecked()
    expect(box('Lavanderia')).not.toBeChecked()
  })

  it('reabrir enquanto a folha desce também volta ao que vale', async () => {
    renderFilter(['c1'])
    const opener = chip()
    await userEvent.click(opener)
    await userEvent.click(box('Lavanderia'))
    fireEvent.click(screen.getByTestId('sheet-backdrop'))
    fireEvent.click(opener) // o segundo toque de um toque duplo no fundo
    expect(box('Cozinha')).toBeChecked()
    expect(box('Lavanderia')).not.toBeChecked()
  })
})
