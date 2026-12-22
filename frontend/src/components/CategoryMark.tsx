import CategoryTile from './CategoryTile'
import { useCategories } from '../lib/categories-context'

/**
 * Ladrilho pequeno antes do nome nas linhas (Hoje, Histórico), com o nome da
 * categoria só para o leitor de tela. Sem categoria (ou removida), nada.
 */
export default function CategoryMark({ id, size = 22 }: { id: string | undefined; size?: number }) {
  const cat = useCategories().byId(id)
  if (!cat) return null
  return (
    <>
      <CategoryTile color={cat.color} icon={cat.icon} size={size} />
      <span className="visually-hidden">{cat.name}</span>
    </>
  )
}
