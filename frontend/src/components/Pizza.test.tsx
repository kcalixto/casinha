import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import Pizza from './Pizza'
import type { Slice } from '../lib/hours'

const slice = (id: string, color: string, minutes: number): Slice => ({
  category: { id, name: id, color, icon: 'chef-hat' },
  minutes,
  entries: [],
})
const kitchen = slice('Cozinha', '#2F9E6E', 300)
const laundry = slice('Lavanderia', '#C99A1E', 130)

function renderPizza(slices: Slice[]) {
  const onPick = vi.fn()
  const { container } = render(<Pizza slices={slices} onPick={onPick} />)
  return { onPick, svg: container.querySelector('svg')!, parts: [...container.querySelectorAll('.pie-slice')] }
}
const fill = (part: Element) => part.querySelector('path')!.getAttribute('fill')

it('uma fatia por categoria, na cor dela; o leitor de tela fica com a lista', () => {
  const { svg, parts } = renderPizza([kitchen, laundry])
  expect(parts.map(fill)).toEqual(['#2F9E6E', '#C99A1E'])
  expect(svg).toHaveAttribute('aria-hidden', 'true')
})

it('leva o ícone da categoria quando ele cabe, na tinta que se vê sobre a cor', () => {
  const { parts } = renderPizza([kitchen, laundry, slice('Jardim', '#7FA632', 5)])
  const icons = parts.map((p) => p.querySelector('svg'))
  expect(icons.map((i) => i?.getAttribute('stroke'))).toEqual(['#ffffff', '#17151f', undefined])
})

it('tocar na fatia, inclusive no ícone, diz qual foi', async () => {
  const { onPick, parts } = renderPizza([kitchen, laundry])
  await userEvent.click(parts[1].querySelector('path')!)
  await userEvent.click(parts[0].querySelector('svg')!)
  expect(onPick.mock.calls).toEqual([[laundry], [kitchen]])
})
