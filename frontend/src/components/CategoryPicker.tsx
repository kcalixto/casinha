import { Link } from 'react-router-dom'
import CategoryTile from './CategoryTile'
import { Skeleton } from './Skeleton'
import { useCategories } from '../lib/categories-context'

/**
 * Escolha da categoria (tarefa e imprevista): cada opção é um rádio com o
 * ladrilho e o nome. Sem categorias cadastradas, leva aos Ajustes.
 */
export default function CategoryPicker({
  value,
  onChange,
  name = 'categoria',
}: {
  value: string
  onChange: (id: string) => void
  name?: string
}) {
  const { categories, loaded } = useCategories()
  if (!loaded) return <Skeleton height={48} radius={16} style={{ display: 'block' }} />
  if (categories.length === 0) {
    return (
      <p className="section-hint">
        Nenhuma categoria cadastrada.{' '}
        <Link to="/ajustes/categorias" className="inline-link">
          Cadastrar categoria
        </Link>
      </p>
    )
  }
  return (
    <div className="category-options">
      {categories.map((c) => {
        const on = value === c.id
        return (
          <label key={c.id} className="category-option" style={on ? { borderColor: c.color, background: `${c.color}1F` } : undefined}>
            <input type="radio" name={name} className="visually-hidden" checked={on} onChange={() => onChange(c.id)} />
            <CategoryTile color={c.color} icon={c.icon} size={32} />
            {c.name}
          </label>
        )
      })}
    </div>
  )
}
