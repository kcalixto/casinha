import { request } from './api'

export type CategoryInput = { name: string; color: string; icon: string }
export type Category = CategoryInput & { id: string; created_at: string; updated_at: string }

/** nos filtros, o id de quem não tem categoria (o mesmo do GET /history) */
export const NO_CATEGORY = '-'

export async function listCategories(): Promise<Category[]> {
  const { categories } = await request<{ categories: Category[] }>('/categories')
  return categories
}

/** a categoria e quanto a usa (tarefas, inclusive excluídas, e imprevistas) */
export function getCategory(id: string): Promise<{ category: Category; in_use: number }> {
  return request(`/categories/${encodeURIComponent(id)}`)
}

export async function saveCategory(id: string | undefined, input: CategoryInput): Promise<Category> {
  const { category } = await request<{ category: Category }>(id ? `/categories/${encodeURIComponent(id)}` : '/categories', {
    method: id ? 'PUT' : 'POST',
    body: JSON.stringify(input),
  })
  return category
}

/** passa tudo o que usa `id` para `to`; devolve quantos itens mudaram */
export async function moveCategory(id: string, to: string): Promise<number> {
  const { moved } = await request<{ moved: number }>(`/categories/${encodeURIComponent(id)}/move`, {
    method: 'POST',
    body: JSON.stringify({ to }),
  })
  return moved
}

export async function deleteCategory(id: string): Promise<void> {
  await request(`/categories/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
