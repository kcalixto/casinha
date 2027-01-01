// O desenho do efeito do dia completo (components/Festa.tsx), em px da tela.

type Point = { x: number; y: number }

/** meia casinha: no fim da barra, ela fica no canto de baixo, à direita (--house no CSS) */
const HALF = 18

/**
 * O voo da casinha: decola da ponta da barra, dá a volta pela esquerda e chega
 * subindo ao meio do app, em `to`. Com a barra fora da tela, ela entra por cima.
 */
export function flight(bar: Pick<DOMRect, 'left' | 'right' | 'bottom' | 'width'>, height: number): { path: string; to: Point } {
  const at = (x: number, y: number) => `${Math.round(x)} ${Math.round(y)}`
  const from = { x: bar.right - HALF, y: Math.max(bar.bottom - HALF, -40) }
  const turn = { x: bar.left + bar.width * 0.1, y: height * 0.46 }
  const to = { x: Math.round(bar.left + bar.width / 2), y: Math.round(height * 0.38) }
  const up = `C ${at(from.x, from.y - height * 0.28)} ${at(turn.x, turn.y - height * 0.5)} ${at(turn.x, turn.y)}`
  return { path: `M ${at(from.x, from.y)} ${up} S ${at(to.x, to.y + height * 0.55)} ${at(to.x, to.y)}`, to }
}

/** n pontos espalhados por igual num disco, como as sementes do girassol: sem sorteio e sem amontoar. */
export function spread(n: number, radius: number): Point[] {
  return Array.from({ length: n }, (_, i) => {
    const angle = i * 2.4
    const r = radius * Math.sqrt((i + 0.5) / n)
    return { x: Math.round(Math.cos(angle) * r), y: Math.round(Math.sin(angle) * r) }
  })
}
