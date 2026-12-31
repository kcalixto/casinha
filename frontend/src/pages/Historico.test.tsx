import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Historico from './Historico'
import { UsersProvider } from '../lib/users'
import { CategoriesProvider } from '../lib/categories-provider'
import { saveSession } from '../lib/session'
import type { HistoryItem } from '../lib/history'
import { categories, jsonResponse, mockApi, userA, users, type ApiCall } from '../test-utils'

const item = (patch: Partial<HistoryItem>): HistoryItem => ({
  task_id: 't1',
  due_date: '2026-12-16',
  title: 'Louça',
  effort: 'light',
  assignee: 'user-a',
  done_by: 'user-a',
  duration: 20,
  resolved_date: '2026-12-16',
  resolved_at: '2026-12-16T10:00:00-03:00',
  task_active: true,
  ...patch,
})

const page1 = [
  item({ category_id: 'c1' }),
  item({ task_id: 't2', title: 'Banheiro', done_by: 'user-b', assignee: 'user-b', duration: 45, resolved_date: '2026-12-15', due_date: '2026-12-15' }),
  item({ task_id: 't3', title: 'Tarefa apagada', task_active: false, resolved_date: '2026-12-15', due_date: '2026-12-15' }),
]
const unplanned = item({ task_id: 'unplanned:u1', title: 'Lavar o tapete', duration: 40, unplanned: true, resolved_date: '2026-12-14', due_date: '2026-12-14' })
const page2 = [item({ task_id: 't4', title: 'Lixo', resolved_date: '2026-12-01', due_date: '2026-12-01' })]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-16T15:00:00Z'))
})
afterEach(() => vi.useRealTimers())

function renderHistorico(extra: Record<string, (c: ApiCall) => Response | Promise<Response>> = {}) {
  saveSession({ token: 'tok', user: userA })
  const ok = () => jsonResponse(200, { occurrence: {} })
  const calls = mockApi({
    'GET /history': (c) => {
      const url = new URL(`http://x${c.path}${c.query ?? ''}`)
      if (url.searchParams.get('cursor') === 'c2') return jsonResponse(200, { items: page2, next_cursor: '' })
      if (url.searchParams.get('by') === 'user-b') return jsonResponse(200, { items: [page1[1]], next_cursor: '' })
      if (url.searchParams.get('unplanned') === '1') return jsonResponse(200, { items: [unplanned], next_cursor: '' })
      return jsonResponse(200, { items: page1, next_cursor: 'c2' })
    },
    'GET /categories': () => jsonResponse(200, { categories }),
    'POST /occurrences/t1/2026-12-16/undo': ok,
    'PATCH /occurrences/t1/2026-12-16': ok,
    ...extra,
  })
  render(
    <MemoryRouter initialEntries={['/ajustes/historico']}>
      <UsersProvider me={userA} initialUsers={users}>
        <CategoriesProvider initialCategories={categories}>
          <Routes>
            <Route path="/ajustes/historico" element={<Historico />} />
            <Route path="/ajustes" element={<p>ajustes</p>} />
          </Routes>
        </CategoriesProvider>
      </UsersProvider>
    </MemoryRouter>,
  )
  return calls
}

/** a linha da feita: tocar nela abre as ações */
const row = (title: string) => screen.findByRole('button', { name: new RegExp(`${title}.*Feita por`) })
const histCalls = (calls: ApiCall[]) => calls.filter((c) => c.path === '/history').map((c) => c.query ?? '')
/** como histCalls, com as vírgulas legíveis */
const histQueries = (calls: ApiCall[]) => histCalls(calls).map(decodeURIComponent)

/** resposta que só chega quando o teste manda */
function deferred() {
  let send!: (r: Response) => void
  const response = new Promise<Response>((r) => (send = r))
  return { response, send }
}

/** abre a folha pelo chip (o que abre um diálogo sem ser linha), toca nas categorias e aplica */
async function filterBy(...names: string[]) {
  await userEvent.click(document.querySelector('.category-chip')!)
  for (const name of names) await userEvent.click(screen.getByRole('checkbox', { name }))
  await userEvent.click(screen.getByRole('button', { name: 'Aplicar' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
}

describe('Historico', () => {
  it('agrupa as feitas por dia com quem fez e o tempo', async () => {
    renderHistorico()
    expect(await screen.findByText('Louça')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Histórico' })).toBeInTheDocument()
    const hoje = screen.getByRole('region', { name: 'Hoje' })
    expect(within(hoje).getByText(/Feita por/)).toHaveTextContent('Feita por você · 20 min')
    const ontem = screen.getByRole('region', { name: 'Ontem' })
    expect(within(ontem).getByText('Banheiro')).toBeInTheDocument()
    expect(within(ontem).getAllByText(/Feita por/)[0]).toHaveTextContent('Feita por B Bruno · 45 min')
  })

  it('a antecipada mostra de que dia ela era', async () => {
    renderHistorico({
      'GET /history': () =>
        jsonResponse(200, { items: [item({ title: 'Lavar o carro', due_date: '2026-12-19' }), item({ task_id: 't2' })], next_cursor: '' }),
    })
    const hoje = await screen.findByRole('region', { name: 'Hoje' })
    expect(within(hoje).getByText('adiantada de sábado, 19/12')).toBeInTheDocument()
    expect(within(hoje).getAllByText(/adiantada de/)).toHaveLength(1)
  })

  it('tarefa excluída fica no histórico sem ações', async () => {
    renderHistorico()
    expect(await screen.findByText('Tarefa apagada')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Tarefa apagada/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByText('Tarefa apagada'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await row('Louça')).toBeInTheDocument()
  })

  it('filtra por pessoa', async () => {
    const calls = renderHistorico()
    await screen.findByText('Louça')
    await userEvent.click(screen.getByRole('button', { name: 'Bruno' }))
    await waitFor(() => expect(screen.queryByText('Louça')).not.toBeInTheDocument())
    expect(screen.getByText('Banheiro')).toBeInTheDocument()
    expect(histCalls(calls)).toEqual(['', '?by=user-b'])
    expect(screen.getByRole('button', { name: 'Bruno' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('carrega mais com o cursor', async () => {
    const calls = renderHistorico()
    await screen.findByText('Louça')
    await userEvent.click(screen.getByRole('button', { name: 'Carregar mais' }))
    expect(await screen.findByText('Lixo')).toBeInTheDocument()
    expect(histCalls(calls)).toEqual(['', '?cursor=c2'])
    expect(screen.getByText('Louça')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument()
  })

  it('tocar na feita desfaz e ajusta, sem ⋯', async () => {
    const calls = renderHistorico()
    await userEvent.click(await row('Louça'))
    expect(screen.queryByRole('button', { name: /Mais ações/ })).not.toBeInTheDocument()
    let sheet = screen.getByRole('dialog', { name: 'Ações para Louça' })
    expect(sheet).toHaveTextContent('Feita por você · 20 min')
    await userEvent.click(within(sheet).getByRole('button', { name: /Desfazer/ }))
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/undo'))).toBe(true))
    expect(await screen.findByRole('status')).toHaveTextContent('Louça: voltou a ficar pendente')

    await userEvent.click(await row('Louça'))
    sheet = await screen.findByRole('dialog', { name: 'Ações para Louça' })
    await userEvent.click(within(sheet).getByRole('button', { name: /Ajustar tempo/ }))
    const feita = await screen.findByRole('dialog', { name: 'Quanto tempo levou?' })
    expect(within(feita).getByTestId('feita-minutes')).toHaveTextContent('20')
    await userEvent.click(within(feita).getByRole('button', { name: 'Mais 5 minutos' }))
    await userEvent.click(within(feita).getByRole('button', { name: 'Salvar 25 min' }))
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ duration: 25 }))
  })

  it('vazio', async () => {
    renderHistorico({ 'GET /history': () => jsonResponse(200, { items: [], next_cursor: '' }) })
    expect(await screen.findByText('Nada feito ainda.')).toBeInTheDocument()
  })

  it('filtra por mais de uma categoria, somando com a pessoa e com o cursor', async () => {
    const calls = renderHistorico()
    await screen.findByText('Louça')
    await filterBy('Lavanderia', 'Cozinha')
    await waitFor(() => expect(histQueries(calls)).toEqual(['', '?category=c1,c2']))
    expect(await screen.findByRole('button', { name: '2 categorias' })).toBeInTheDocument()
    await screen.findByText('Louça')
    await userEvent.click(screen.getByRole('button', { name: 'Ana' }))
    await screen.findByText('Louça')
    await userEvent.click(screen.getByRole('button', { name: 'Carregar mais' }))
    await screen.findByText('Lixo')
    expect(histQueries(calls)).toEqual(['', '?category=c1,c2', '?by=user-a&category=c1,c2', '?by=user-a&category=c1,c2&cursor=c2'])
  })

  it('fechar a folha, ou aplicar o que já vale, não busca nada', async () => {
    const calls = renderHistorico()
    await screen.findByText('Louça')
    await userEvent.click(screen.getByRole('button', { name: 'Categoria' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Cozinha' }))
    await userEvent.click(screen.getByTestId('sheet-backdrop'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await filterBy()
    expect(screen.getByText('Louça')).toBeInTheDocument()
    expect(histCalls(calls)).toEqual([''])
  })

  it('filtro sem resultado', async () => {
    renderHistorico({
      'GET /history': (c) => jsonResponse(200, { items: c.query ? [] : page1, next_cursor: '' }),
    })
    await screen.findByText('Louça')
    await filterBy('Sem categoria')
    // status: o leitor de tela anuncia, porque o foco voltou para o chip
    expect(await screen.findByText('Nada feito com esse filtro.')).toHaveAttribute('role', 'status')
    await filterBy('Sem categoria') // desmarca
    await screen.findByText('Louça')
    await userEvent.click(screen.getByRole('button', { name: 'Bruno' }))
    expect(await screen.findByText('Nada feito com esse filtro.')).toBeInTheDocument()
  })

  describe('trocar o filtro com uma página ainda vindo', () => {
    /** Louça na tela, "Carregar mais" no ar e, na lista nova da Cozinha, outro "Carregar mais" */
    async function switchFilter() {
      const older = deferred()
      const newer = deferred()
      const calls = renderHistorico({
        'GET /history': (c) => {
          const q = new URLSearchParams(c.query)
          if (q.get('cursor') === 'n2') return newer.response
          if (q.get('cursor')) return older.response
          return jsonResponse(200, q.get('category') ? { items: [page1[0]], next_cursor: 'n2' } : { items: page1, next_cursor: 'c2' })
        },
      })
      await screen.findByText('Banheiro')
      await userEvent.click(screen.getByRole('button', { name: 'Carregar mais' }))
      await filterBy('Cozinha')
      // a lista nova já pode carregar mais
      expect(await screen.findByRole('button', { name: 'Carregar mais' })).toBeEnabled()
      return { calls, older, newer }
    }

    it('descarta a página do filtro anterior', async () => {
      const { calls, older } = await switchFilter()
      await act(async () => older.send(jsonResponse(200, { items: page2, next_cursor: 'c3' })))
      expect(screen.getByText('Louça')).toBeInTheDocument()
      expect(screen.queryByText('Lixo')).not.toBeInTheDocument()
      expect(histQueries(calls)).toEqual(['', '?cursor=c2', '?category=c1'])
    })

    it('ela não mexe no "carregando" da nova', async () => {
      const { older, newer } = await switchFilter()
      await userEvent.click(screen.getByRole('button', { name: 'Carregar mais' }))
      await act(async () => older.send(jsonResponse(200, { items: page2, next_cursor: 'c3' })))
      expect(document.querySelector('.history-more button')).toBeDisabled()
      await act(async () => newer.send(jsonResponse(200, { items: page2, next_cursor: '' })))
      expect(screen.getByText('Lixo')).toBeInTheDocument()
    })

    it('nem avisa que falhou', async () => {
      const { older } = await switchFilter()
      await act(async () => older.send(jsonResponse(500, { error: 'erro interno' })))
      expect(screen.queryByText('Não deu para carregar mais.')).not.toBeInTheDocument()
    })
  })

  it('enquanto a lista do filtro novo não chega, nem linha nem "Carregar mais" da anterior', async () => {
    const answers: Record<string, ReturnType<typeof deferred>> = { 'user-a': deferred(), 'user-b': deferred() }
    renderHistorico({
      'GET /history': (c) => answers[new URLSearchParams(c.query).get('by') ?? '']?.response ?? jsonResponse(200, { items: page1, next_cursor: 'c2' }),
    })
    await screen.findByText('Louça')
    await userEvent.click(screen.getByRole('button', { name: 'Bruno' }))
    expect(screen.getByLabelText('Carregando')).toBeInTheDocument()
    expect(screen.queryByText('Louça')).not.toBeInTheDocument()
    expect(document.querySelector('.history-more')).toBeNull()
    // a de Bruno chega depois de já ter trocado para Ana: não vale mais
    await userEvent.click(screen.getByRole('button', { name: 'Ana' }))
    await act(async () => answers['user-b'].send(jsonResponse(200, { items: [page1[1]], next_cursor: '' })))
    expect(screen.queryByText('Banheiro')).not.toBeInTheDocument()
    await act(async () => answers['user-a'].send(jsonResponse(200, { items: [page1[0]], next_cursor: '' })))
    expect(screen.getByText('Louça')).toBeInTheDocument()
  })

  it('falha ao carregar: avisa e tenta de novo; trocar o filtro volta ao skeleton', async () => {
    let down = true
    const slow = deferred()
    renderHistorico({
      'GET /history': (c) => {
        if (c.query) return slow.response
        return down ? jsonResponse(500, { error: 'erro interno' }) : jsonResponse(200, { items: page1, next_cursor: '' })
      },
    })
    expect(await screen.findByText('Não deu para carregar o histórico.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Bruno' }))
    expect(screen.getByLabelText('Carregando')).toBeInTheDocument()
    expect(screen.queryByText('Não deu para carregar o histórico.')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Todos' }))
    await screen.findByText('Não deu para carregar o histórico.')
    down = false
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('Louça')).toBeInTheDocument()
  })

  describe('com o fim da lista à vista', () => {
    // o jsdom não tem IntersectionObserver: este avisa uma vez, ao observar
    beforeEach(() => {
      vi.stubGlobal(
        'IntersectionObserver',
        class {
          notify: IntersectionObserverCallback
          constructor(notify: IntersectionObserverCallback) {
            this.notify = notify
          }
          observe() {
            this.notify([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
          }
          disconnect() {}
        },
      )
    })

    it('carrega mais sozinho; se falhar, avisa e espera o toque', async () => {
      let down = true
      const calls = renderHistorico({
        'GET /history': (c) => {
          if (!c.query) return jsonResponse(200, { items: page1, next_cursor: 'c2' })
          return down ? jsonResponse(500, { error: 'erro interno' }) : jsonResponse(200, { items: page2, next_cursor: '' })
        },
      })
      expect(await screen.findByText('Não deu para carregar mais.')).toBeInTheDocument()
      expect(histCalls(calls)).toEqual(['', '?cursor=c2'])
      down = false
      await userEvent.click(screen.getByRole('button', { name: 'Carregar mais' }))
      expect(await screen.findByText('Lixo')).toBeInTheDocument()
    })

    it('a lista recarregada depois de uma ação volta a carregar mais', async () => {
      const older = deferred()
      let more = 0
      const calls = renderHistorico({
        'GET /history': (c) => {
          if (!c.query) return jsonResponse(200, { items: page1, next_cursor: 'c2' })
          return more++ ? jsonResponse(200, { items: page2, next_cursor: '' }) : older.response
        },
      })
      await userEvent.click(await row('Louça'))
      await userEvent.click(screen.getByRole('button', { name: /Desfazer/ }))
      await waitFor(() => expect(histCalls(calls).filter((q) => q === '')).toHaveLength(2))
      await act(async () => older.send(jsonResponse(200, { items: page2, next_cursor: '' })))
      expect(await screen.findByText('Lixo')).toBeInTheDocument()
      expect(histCalls(calls).filter((q) => q === '?cursor=c2')).toHaveLength(2)
    })
  })

  it('mostra skeleton enquanto carrega', () => {
    renderHistorico()
    expect(screen.getByLabelText('Carregando')).toBeInTheDocument()
  })

  it('filtra só as imprevistas, com o selo, e desfazer volta a pendente', async () => {
    const calls = renderHistorico({ 'POST /occurrences/unplanned%3Au1/2026-12-14/undo': () => jsonResponse(200, { occurrence: {} }) })
    await screen.findByText('Banheiro')
    await userEvent.click(screen.getByRole('button', { name: 'Imprevistas' }))
    expect(await screen.findByText('Lavar o tapete')).toBeInTheDocument()
    expect(screen.queryByText('Banheiro')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Imprevistas' })).toHaveAttribute('aria-pressed', 'true')
    expect(calls.filter((c) => c.path === '/history').map((c) => c.query)).toContain('?unplanned=1')
    expect(screen.getByText('Imprevista')).toBeInTheDocument()
    await userEvent.click(await row('Lavar o tapete'))
    const sheet = screen.getByRole('dialog', { name: 'Ações para Lavar o tapete' })
    expect(sheet).toHaveTextContent('Volta a ficar pendente e deixa de contar horas')
    await userEvent.click(within(sheet).getByRole('button', { name: /Desfazer/ }))
    await waitFor(() => expect(calls.some((c) => c.path === '/occurrences/unplanned%3Au1/2026-12-14/undo')).toBe(true))
    expect(await screen.findByText('Lavar o tapete: voltou a ficar pendente')).toBeInTheDocument()
  })

  it('excluir a imprevista pede confirmação e recarrega; a de tarefa não tem Excluir', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    const calls = renderHistorico({ 'DELETE /occurrences/unplanned%3Au1/2026-12-14': () => new Response(null, { status: 204 }) })
    await userEvent.click(await row('Louça'))
    expect(screen.queryByRole('button', { name: /Excluir/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Imprevistas' }))
    await userEvent.click(await row('Lavar o tapete'))
    const remove = screen.getByRole('button', { name: /^Excluir imprevista\s*Apaga de vez$/ })
    await userEvent.click(remove)
    expect(confirm).toHaveBeenLastCalledWith('Excluir esta imprevista? Não dá para desfazer.')
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false)
    const loads = histCalls(calls).length
    await userEvent.click(remove)
    await waitFor(() => expect(calls.find((c) => c.method === 'DELETE')).toMatchObject({ path: '/occurrences/unplanned%3Au1/2026-12-14', query: '?status=done' }))
    expect(await screen.findByText('Lavar o tapete: excluída')).toBeInTheDocument()
    await waitFor(() => expect(histCalls(calls)).toHaveLength(loads + 1))
    confirm.mockRestore()
  })

  it('mostra o ladrilho da categoria; sem categoria, sem ladrilho', async () => {
    renderHistorico()
    const louca = (await screen.findByText('Louça')).closest('.today-row')!
    expect(louca.querySelector('.category-tile svg')).toHaveClass('lucide-chef-hat')
    expect(louca.querySelector('.category-tile')!.parentElement).toHaveClass('name-line')
    expect(louca.querySelector('.category-tile')!.closest('.today-name-row')).toBeNull()
    expect(within(louca as HTMLElement).getByText('Cozinha')).toHaveClass('visually-hidden')
    expect(screen.getByText('Banheiro').closest('.today-row')!.querySelector('.category-tile')).toBeNull()
  })
})
