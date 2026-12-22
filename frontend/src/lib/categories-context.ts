import { createContext, useContext } from 'react'
import type { Category } from './categories'

export type CategoriesContextValue = {
  categories: Category[]
  /** false enquanto a primeira busca não voltou */
  loaded: boolean
  byId: (id: string | undefined) => Category | undefined
  /** busca de novo (depois de criar, editar, mover ou excluir) */
  reload: () => Promise<void>
}

// Fora do provider (testes de tela que não usam categoria): lista vazia.
const empty: CategoriesContextValue = { categories: [], loaded: true, byId: () => undefined, reload: async () => {} }

export const CategoriesContext = createContext<CategoriesContextValue>(empty)

export const useCategories = () => useContext(CategoriesContext)
