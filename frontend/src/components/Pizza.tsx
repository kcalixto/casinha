import { createElement } from 'react'
import { iconOf } from '../lib/category-options'
import type { Slice } from '../lib/hours'
import { pieShapes } from '../lib/pie'
import { inkOn } from '../lib/theme'

const R = 110
const ICON = 24

type Props = { slices: Slice[]; onPick: (slice: Slice) => void }

/**
 * O tempo por categoria. É só para o olho e o dedo: o nome, o teclado, o
 * leitor de tela e a fatia fina demais ficam com a lista de baixo.
 */
export default function Pizza({ slices, onPick }: Props) {
  const shapes = pieShapes(slices.map((s) => s.minutes), R, ICON)
  return (
    <svg className="pie" viewBox={`0 0 ${2 * R} ${2 * R}`} aria-hidden="true">
      {slices.map((s, i) => {
        const { d, icon } = shapes[i]
        const { id, color, icon: name } = s.category
        return (
          <g key={id} className="pie-slice" onClick={() => onPick(s)}>
            <path d={d} fill={color} />
            {icon && createElement(iconOf(name), { x: icon.x - ICON / 2, y: icon.y - ICON / 2, size: ICON, color: inkOn(color), strokeWidth: 2 })}
          </g>
        )
      })}
    </svg>
  )
}
