import { Link } from 'react-router-dom'
import CategoryTile from '../components/CategoryTile'
import { SkeletonRows } from '../components/Skeleton'
import { BackIcon, PlusIcon } from '../components/icons'
import { useCategories } from '../lib/categories-context'

// Sem mockup: segue os tokens e a lista de Tarefas.
export default function Categorias() {
  const { categories, loaded } = useCategories()
  return (
    <main className="page page-enter">
      <header className="form-header">
        <Link to="/ajustes" aria-label="Voltar" className="icon-button">
          <BackIcon />
        </Link>
        <h1 className="form-title">Categorias</h1>
      </header>

      {!loaded && (
        <div className="task-list skeleton-list">
          <SkeletonRows count={3} />
        </div>
      )}
      {loaded && categories.length === 0 && (
        <p className="page-note">Nenhuma categoria ainda. Elas agrupam as tarefas com um ícone e uma cor.</p>
      )}
      {loaded && categories.length > 0 && (
        <ul className="task-list category-list">
          {categories.map((c, i) => (
            <li key={c.id} className="row-enter" style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}>
              <Link to={`/ajustes/categorias/${c.id}`} className="task-row">
                <CategoryTile color={c.color} icon={c.icon} size={40} />
                <span className="task-row-title">{c.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link to="/ajustes/categorias/nova" className="fab">
        <PlusIcon size={20} />
        Nova categoria
      </Link>
    </main>
  )
}
