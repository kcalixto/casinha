// Geometria da pizza de Horas: só contas, sem desenhar nada.

/** O contorno da fatia (path do SVG) e o centro do ícone, se ele cabe nela. */
export type PieShape = { d: string; icon: { x: number; y: number } | null }

/** A que altura do raio fica o ícone: no meio da parte larga da fatia. */
const ICON_RING = 0.62
/** Parte da volta que toda fatia ocupa: menos que isso, ela some no vão entre as vizinhas. */
const MIN_SHARE = 0.01

const round = (n: number) => Math.round(n * 100) / 100

/**
 * Uma pizza de raio `r` e centro (r, r): uma fatia por valor, na ordem dada,
 * no sentido horário a partir do topo. `icon` é o lado do ícone.
 */
export function pieShapes(values: number[], r: number, icon: number): PieShape[] {
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
  const sizes = values.map((v) => Math.max(v, sum(values) * MIN_SHARE))
  const total = sum(sizes)
  const at = (angle: number, radius: number) => ({ x: round(r + radius * Math.sin(angle)), y: round(r - radius * Math.cos(angle)) })
  let from = 0
  return sizes.map((v) => {
    // um arco de volta inteira começa e termina no mesmo ponto, e o SVG não o desenha
    if (v === total) return { d: `M${r} 0A${r} ${r} 0 1 1 ${r} ${2 * r}A${r} ${r} 0 1 1 ${r} 0Z`, icon: { x: r, y: r } }
    const half = (v / total) * Math.PI
    const [a, b] = [at(from, r), at(from + 2 * half, r)]
    const middle = at(from + half, r * ICON_RING)
    from += 2 * half
    // cabe se a beirada mais próxima está além do canto do ícone
    const room = r * ICON_RING * Math.sin(Math.min(half, Math.PI / 2))
    return {
      d: `M${r} ${r}L${a.x} ${a.y}A${r} ${r} 0 ${half > Math.PI / 2 ? 1 : 0} 1 ${b.x} ${b.y}Z`,
      icon: room >= icon * Math.SQRT1_2 ? middle : null,
    }
  })
}
