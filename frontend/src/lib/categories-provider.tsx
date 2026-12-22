import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { listCategories, type Category } from './categories'
import { CategoriesContext, type CategoriesContextValue } from './categories-context'

/** Categorias de GET /categories. `initialCategories` pula a busca (testes). */
export function CategoriesProvider({ initialCategories, children }: { initialCategories?: Category[]; children: ReactNode }) {
  const [categories, setCategories] = useState<Category[]>(initialCategories ?? [])
  const [loaded, setLoaded] = useState(!!initialCategories)

  const reload = useCallback(async () => {
    try {
      setCategories(await listCategories())
    } catch {
      // sem a lista, as telas mostram sem ladrilho; 401 já limpa a sessão
    }
    setLoaded(true)
  }, [])

  useEffect(() => {
    if (initialCategories) return
    let alive = true
    listCategories()
      .then((list) => alive && setCategories(list))
      .catch(() => {})
      .finally(() => alive && setLoaded(true))
    return () => {
      alive = false
    }
  }, [initialCategories])

  const value = useMemo<CategoriesContextValue>(
    () => ({ categories, loaded, reload, byId: (id) => (id ? categories.find((c) => c.id === id) : undefined) }),
    [categories, loaded, reload],
  )
  return <CategoriesContext.Provider value={value}>{children}</CategoriesContext.Provider>
}
