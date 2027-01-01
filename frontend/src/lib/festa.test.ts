import { describe, expect, it } from 'vitest'
import { flight, spread } from './festa'

/** os números de um path, em ordem */
const numbers = (d: string) => d.match(/-?\d+(\.\d+)?/g)!.map(Number)

describe('flight', () => {
  const bar = { left: 20, right: 370, bottom: 250, width: 350 }

  it('sai de cima da casinha, na ponta da barra, e termina no meio do app', () => {
    const { path, to } = flight(bar, 844)
    const n = numbers(path)
    expect(n.slice(0, 2)).toEqual([352, 232])
    expect(n.slice(-2)).toEqual([to.x, to.y])
    expect(to.x).toBe(195)
    expect(to.y).toBeGreaterThan(200)
    expect(to.y).toBeLessThan(422)
  })

  it('começa e termina subindo, e dá a volta sem sair pelos lados', () => {
    const { path, to } = flight(bar, 844)
    const [x0, y0, c1x, c1y, , , turnX, , s2x, s2y] = numbers(path)
    expect(c1x).toBe(x0)
    expect(c1y).toBeLessThan(y0)
    expect(s2x).toBe(to.x)
    expect(s2y).toBeGreaterThan(to.y)
    expect(turnX).toBeGreaterThan(bar.left)
    expect(turnX).toBeLessThan(to.x)
  })

  it('com a barra fora da tela (página rolada), entra logo acima dela', () => {
    const [, y] = numbers(flight({ ...bar, bottom: -500 }, 844).path)
    expect(y).toBe(-40)
  })
})

describe('spread', () => {
  it('espalha os pontos pelo disco, sem encostar um no outro', () => {
    const points = spread(16, 160)
    expect(points).toHaveLength(16)
    for (const p of points) expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(160)
    const gaps = points.flatMap((p, i) => points.slice(i + 1).map((q) => Math.hypot(p.x - q.x, p.y - q.y)))
    expect(Math.min(...gaps)).toBeGreaterThan(40)
    // nenhum lado fica vazio
    for (const side of [1, -1]) {
      expect(points.filter((p) => p.x * side > 0).length).toBeGreaterThan(5)
      expect(points.filter((p) => p.y * side > 0).length).toBeGreaterThan(5)
    }
  })
})
