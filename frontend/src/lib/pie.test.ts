import { describe, expect, it } from 'vitest'
import { pieShapes } from './pie'

const paths = (values: number[]) => pieShapes(values, 100, 24).map((s) => s.d)
const icons = (values: number[]) => pieShapes(values, 100, 24).map((s) => s.icon)

describe('pieShapes', () => {
  it('uma fatia por valor, no sentido horário a partir do topo', () => {
    expect(paths([2, 1, 1])).toEqual([
      'M100 100L100 0A100 100 0 0 1 100 200Z',
      'M100 100L100 200A100 100 0 0 1 0 100Z',
      'M100 100L0 100A100 100 0 0 1 100 0Z',
    ])
  })
  it('a fatia maior que a metade dá a volta pelo lado longo', () => {
    expect(paths([3, 1])[0]).toBe('M100 100L100 0A100 100 0 1 1 0 100Z')
  })
  it('sozinha, é o círculo inteiro, com o ícone no meio', () => {
    expect(pieShapes([7], 100, 24)).toEqual([{ d: 'M100 0A100 100 0 1 1 100 200A100 100 0 1 1 100 0Z', icon: { x: 100, y: 100 } }])
  })
  it('a fatia de quase nada ainda aparece, com perto de 1% da volta', () => {
    // onde termina a primeira fatia; a segunda vai dali até o topo (100, 0)
    const end = (values: number[]) => paths(values)[0].match(/1 (\S+) (\S+)Z$/)!.slice(1).map(Number)
    expect(100 - end([9999, 1])[0]).toBeGreaterThan(6)
    expect(end([98, 2])).toEqual([87.47, 0.79]) // daí para cima, a proporção é a de verdade
  })
  it('o ícone fica no meio da fatia', () => {
    expect(icons([1, 1])).toEqual([{ x: 162, y: 100 }, { x: 38, y: 100 }])
  })
  it('sem ícone na fatia em que ele não cabe', () => {
    expect(icons([85, 10, 5]).map(Boolean)).toEqual([true, true, false])
    // quase tudo: a fatia grande tem lugar de sobra
    expect(icons([99, 1]).map(Boolean)).toEqual([true, false])
  })
})
