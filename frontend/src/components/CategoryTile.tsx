import { createElement } from 'react'
import { iconOf } from '../lib/category-options'

/**
 * Ladrilho da categoria: o ícone na cor dela, fundo da mesma cor a ~12% e
 * borda a ~20%. Decorativo: o nome da categoria sempre aparece junto.
 */
export default function CategoryTile({ color, icon, size = 44 }: { color: string; icon: string; size?: number }) {
  return (
    <span
      className="category-tile"
      aria-hidden="true"
      style={{ width: size, height: size, color, background: `${color}1F`, borderColor: `${color}33` }}
    >
      {createElement(iconOf(icon), { size: Math.round(size * 0.45), strokeWidth: 2 })}
    </span>
  )
}
