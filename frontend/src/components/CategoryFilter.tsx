import { useState } from 'react'
import CategoryTile from './CategoryTile'
import Sheet from './Sheet'
import { ChevronIcon } from './icons'
import { NO_CATEGORY, type Category } from '../lib/categories'
import { useCategories } from '../lib/categories-context'
import { useClosable } from '../lib/use-closable'

/** uma categoria, ou o "Sem categoria" (sem cor nem ícone) */
type Option = Pick<Category, 'id' | 'name'> & Partial<Category>

/** o que está marcado leva a cor da categoria; sem uma cor só, a do texto */
const chosen = (color?: string) => ({ borderColor: color ?? 'var(--ink)', background: color && `${color}1F` })

type Props = {
  /** ids que valem agora, NO_CATEGORY entre eles; vazio = todas */
  value: string[]
  onChange: (ids: string[]) => void
}

/**
 * Filtro por categoria: o chip mostra o que vale e abre a folha para marcar
 * uma ou mais. Sem categoria cadastrada, não há o que filtrar: nada aparece.
 */
export default function CategoryFilter({ value, onChange }: Props) {
  const { categories, byId } = useCategories()
  const sheet = useClosable<true>()
  if (categories.length === 0) return null
  const one = value.length === 1 ? byId(value[0]) : undefined
  let label = 'Categoria'
  if (value.length > 1) label = `${value.length} categorias`
  else if (value.length === 1) label = one?.name ?? 'Sem categoria'
  return (
    <>
      <button
        type="button"
        className="category-chip"
        aria-haspopup="dialog"
        aria-label={one && `Categoria: ${one.name}`}
        style={value.length ? chosen(one?.color) : undefined}
        onClick={() => sheet.open(true)}
      >
        {one && <CategoryTile color={one.color} icon={one.icon} size={24} />}
        {label}
        <ChevronIcon size={16} down />
      </button>
      {sheet.value && (
        <CategorySheet
          value={value}
          closing={sheet.closing}
          onApply={(ids) => {
            sheet.close()
            onChange(ids)
          }}
          onClose={sheet.close}
        />
      )}
    </>
  )
}

/** As marcas só valem no Aplicar: cada toque seria uma busca nova. */
function CategorySheet({ value, closing, onApply, onClose }: { value: string[]; closing: boolean; onApply: (ids: string[]) => void; onClose: () => void }) {
  const { categories } = useCategories()
  const [marked, setMarked] = useState(value)
  const toggle = (id: string) => setMarked((cur) => (cur.includes(id) ? cur.filter((m) => m !== id) : [...cur, id]))
  const options: Option[] = [...categories, { id: NO_CATEGORY, name: 'Sem categoria' }]
  return (
    <Sheet label="Filtrar por categoria" onClose={onClose} closing={closing}>
      <div className="category-sheet">
        <h1 className="sheet-title">Filtrar por categoria</h1>
        <div className="category-options">
          {options.map((c) => {
            const on = marked.includes(c.id)
            return (
              <label key={c.id} className="category-option" style={on ? chosen(c.color) : undefined}>
                <input type="checkbox" className="visually-hidden" checked={on} onChange={() => toggle(c.id)} />
                {c.color && c.icon && <CategoryTile color={c.color} icon={c.icon} size={32} />}
                {c.name}
              </label>
            )
          })}
        </div>
        <div className="feita-actions">
          <button type="button" className="btn-primary" onClick={() => onApply(options.map((c) => c.id).filter((id) => marked.includes(id)))}>
            Aplicar
          </button>
          <button type="button" className="link-button" onClick={() => setMarked([])}>
            Limpar
          </button>
        </div>
      </div>
    </Sheet>
  )
}
