import { Ellipsis } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import options from '../../../backend/internal/categories/options.json'
import { COLORS, ICONS, colorName, iconOf } from './category-options'

describe('opções de categoria', () => {
  it('usa as listas do JSON do back, na mesma ordem', () => {
    expect(COLORS).toEqual(options.colors)
    expect(ICONS.map((i) => i.name)).toEqual(options.icons)
  })

  it('todo ícone do JSON tem componente e rótulo', () => {
    for (const name of options.icons) {
      const icon = ICONS.find((i) => i.name === name)
      expect(icon?.Icon, name).toBeTruthy()
      expect(icon?.label, name).toMatch(/\S/)
      expect(iconOf(name), name).toBe(icon?.Icon)
    }
    expect(new Set(ICONS.map((i) => i.label)).size).toBe(ICONS.length)
  })

  it('toda cor tem nome', () => {
    for (const hex of options.colors) expect(colorName(hex), hex).toMatch(/\S/)
    expect(new Set(options.colors.map(colorName)).size).toBe(options.colors.length)
  })

  it('ícone desconhecido cai no genérico', () => {
    expect(iconOf('rocket')).toBe(Ellipsis)
    expect(iconOf('')).toBe(Ellipsis)
    expect(colorName('#000000')).toBe('Cor')
  })
})
