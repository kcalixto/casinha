import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import CategoryTile from './CategoryTile'

describe('CategoryTile', () => {
  it('ladrilho decorativo na cor da categoria, ícone a 45%', () => {
    const { container } = render(<CategoryTile color="#2F9E6E" icon="chef-hat" />)
    const tile = container.firstElementChild as HTMLElement
    expect(tile).toHaveAttribute('aria-hidden', 'true')
    expect(tile.style.width).toBe('44px')
    expect(tile.style.height).toBe('44px')
    expect(tile.style.color).toBe('rgb(47, 158, 110)')
    expect(tile.style.background).toContain('rgba(47, 158, 110, 0.12')
    expect(tile.style.borderColor).toContain('rgba(47, 158, 110, 0.2')
    const svg = tile.querySelector('svg')!
    expect(svg.getAttribute('width')).toBe('20')
    expect(svg).toHaveClass('lucide-chef-hat')
  })

  it('tamanho por parâmetro e ícone desconhecido no genérico', () => {
    const { container } = render(<CategoryTile color="#4F7CD9" icon="rocket" size={56} />)
    const tile = container.firstElementChild as HTMLElement
    expect(tile.style.width).toBe('56px')
    expect(tile.querySelector('svg')).toHaveClass('lucide-ellipsis')
    expect(tile.querySelector('svg')!.getAttribute('width')).toBe('25')
  })
})
