import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Home from './Home'
import { UsersProvider } from '../lib/users'
import { CategoriesProvider } from '../lib/categories-provider'
import { saveSession } from '../lib/session'
import type { Occ } from '../lib/today'
import { categories, deferred, jsonResponse, mockApi, occ, todayOccs, userA, users, type ApiCall, type Handler } from '../test-utils'

function EditStub() {
  return <p>editar {useParams().id}</p>
}

function renderHome(routes: Record<string, Handler> = {}, list = todayOccs) {
  saveSession({ token: 'tok', user: userA })
  const ok = () => jsonResponse(200, { occurrence: {} })
  const calls = mockApi({
    'GET /today': () => jsonResponse(200, { date: '2026-12-15', occurrences: list }),
    'POST /occurrences/t2/2026-12-15/complete': ok,
    'POST /occurrences/t2/2026-12-15/undo': ok,
    'POST /occurrences/t2/2026-12-15/skip': ok,
    'POST /occurrences/t2/2026-12-15/delegate': ok,
    'PATCH /occurrences/t2/2026-12-15': ok,
    'POST /occurrences/t1/2026-12-14/complete': ok,
    'POST /occurrences/t4/2026-12-15/complete': ok,
    ...routes,
  })
  render(
    <MemoryRouter>
      <UsersProvider me={userA} initialUsers={users}>
        <CategoriesProvider initialCategories={categories}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<p>tela de login</p>} />
            <Route path="/tarefas/:id" element={<EditStub />} />
          </Routes>
        </CategoriesProvider>
      </UsersProvider>
    </MemoryRouter>,
  )
  return calls
}

const todayOf = (occurrences: Occ[]) => jsonResponse(200, { date: '2026-12-15', occurrences })
const cameBack = () => act(() => void document.dispatchEvent(new Event('visibilitychange')))
const posts = (calls: ApiCall[]) => calls.filter((c) => c.method !== 'GET').map((c) => `${c.method} ${c.path}`)
const todayLoads = (calls: ApiCall[]) => calls.filter((c) => c.path === '/today').length
/** a linha da tarefa: tocar nela abre as ações (o círculo é outro botão) */
const row = (title: string, when = '') => screen.findByRole('button', { name: new RegExp(`^${title}.*${when}`) })

describe('Home', () => {
  it('abre no meu painel com atrasadas separadas, pendentes e feitas', async () => {
    renderHome()
    expect(await screen.findByText('Louça')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Oi, Ana' })).toBeInTheDocument()
    expect(screen.getByText('Terça, 15 de dezembro')).toHaveStyle({ color: '#3B6FB6' })
    expect(screen.getByRole('banner')).toHaveStyle({ background: '#E3ECF8' })
    expect(screen.getByRole('progressbar', { name: 'Seu dia' })).toHaveAttribute('aria-valuenow', '20')
    expect(screen.getByText('10 min de 50 min')).toBeInTheDocument()

    const late = screen.getByRole('region', { name: 'Atrasadas' })
    expect(within(late).getAllByText('Regar as plantas')).toHaveLength(2)
    expect(within(late).getByText('domingo · 10 min')).toBeInTheDocument()
    expect(within(late).getByText('ontem · 10 min')).toBeInTheDocument()
    expect(within(late).getByText('2')).toBeInTheDocument()

    const hoje = screen.getByRole('region', { name: 'Hoje' })
    expect(within(hoje).getByText('1 de 2 feita')).toBeInTheDocument()
    expect(within(hoje).getByText('20 min · Leve · Alternada')).toBeInTheDocument()
    expect(within(hoje).getByText('Fazer o café')).toBeInTheDocument()
    expect(within(hoje).getByText(/Feita por você · 10 min/)).toHaveTextContent(/^Feita por você · 10 min$/)
    expect(screen.queryByText('Limpar o banheiro')).not.toBeInTheDocument()
  })

  it('a feita para a outra pessoa aparece no meu painel, com de quem era, sem contar no progresso', async () => {
    renderHome()
    await screen.findByText('Louça')
    const hoje = screen.getByRole('region', { name: 'Hoje' })
    expect(within(hoje).getByText('Aspirar a sala')).toBeInTheDocument()
    expect(within(hoje).getByText(/30 min/).closest('.done-detail')).toHaveTextContent(/^Feita por você · 30 min · B era de Bruno$/)
    expect(within(hoje).getByText('1 de 2 feita')).toBeInTheDocument()
  })

  it('"era sua" no painel de quem fez a minha tarefa', async () => {
    const list = [occ({ task_id: 't6', title: 'Varrer', status: 'done', done_by: 'user-b', duration: 15 })]
    renderHome({}, list)
    await screen.findByText('Varrer')
    expect(screen.getByText(/Feita por/)).toHaveTextContent(/^Feita por B Bruno · 15 min$/)
    await userEvent.click(screen.getByRole('button', { name: 'Ver painel de Bruno' }))
    const hoje = screen.getByRole('region', { name: 'Hoje' })
    expect(within(hoje).getByText(/Feita por/).closest('.done-detail')).toHaveTextContent(/^Feita por Bruno · 15 min · A era sua$/)
    expect(screen.queryByText('Nada para hoje.')).not.toBeInTheDocument()
    expect(screen.queryByText(/de \d+ feita/)).not.toBeInTheDocument()
  })

  it('tocar na linha abre as ações, sem ⋯ e sem chamar nada', async () => {
    const calls = renderHome()
    await userEvent.click(await row('Louça'))
    const sheet = screen.getByRole('dialog', { name: 'Ações para Louça' })
    for (const name of [/^Feita/, /^Passar para Bruno/, /^Pular esta vez/, /^Ver e editar tarefa/]) {
      expect(within(sheet).getByRole('button', { name })).toBeInTheDocument()
    }
    expect(screen.queryByRole('button', { name: /Mais ações/ })).not.toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: /Excluir/ })).not.toBeInTheDocument()
    expect(posts(calls)).toEqual([])
    expect(todayLoads(calls)).toBe(1)
  })

  it('cada atrasada abre as ações da própria data', async () => {
    const calls = renderHome()
    await userEvent.click(await row('Regar as plantas', 'ontem'))
    const sheet = screen.getByRole('dialog', { name: 'Ações para Regar as plantas' })
    await userEvent.click(within(sheet).getByRole('button', { name: /^Feita/ }))
    await waitFor(() => expect(posts(calls)).toEqual(['POST /occurrences/t1/2026-12-14/complete']))
  })

  it('o círculo conclui sem abrir as ações', async () => {
    const calls = renderHome()
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar Louça como feita' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(posts(calls)).toEqual(['POST /occurrences/t2/2026-12-15/complete']))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('pelo teclado: Enter e espaço abrem as ações, e fechar devolve o foco à linha', async () => {
    renderHome()
    const louca = await row('Louça')
    for (const key of ['{Enter}', ' ']) {
      louca.focus()
      await userEvent.keyboard(key)
      expect(screen.getByRole('dialog', { name: 'Ações para Louça' })).toBeInTheDocument()
      await userEvent.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      // o foco volta num efeito, logo depois de a folha sair da tela
      await waitFor(() => expect(louca).toHaveFocus())
    }
  })

  it('tocar na feita, no painel de quem fez, também desfaz', async () => {
    const calls = renderHome({ 'POST /occurrences/t5/2026-12-15/undo': () => jsonResponse(200, { occurrence: {} }) })
    await screen.findByText('Louça')
    await userEvent.click(await row('Aspirar a sala'))
    const sheet = screen.getByRole('dialog', { name: 'Ações para Aspirar a sala' })
    await userEvent.click(within(sheet).getByRole('button', { name: /Desfazer/ }))
    await waitFor(() => expect(posts(calls)).toEqual(['POST /occurrences/t5/2026-12-15/undo']))
  })

  it('troca para o painel da outra pessoa e volta', async () => {
    renderHome()
    await screen.findByText('Louça')
    await userEvent.click(screen.getByRole('button', { name: 'Ver painel de Bruno' }))
    expect(screen.getByRole('heading', { name: 'Bruno' })).toBeInTheDocument()
    expect(screen.getByText('Você está vendo o painel de Bruno')).toBeInTheDocument()
    expect(screen.getByRole('banner')).toHaveStyle({ background: '#FBE6DE' })
    expect(screen.getByText('Nada atrasado')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Dia de Bruno' })).toHaveAttribute('aria-valuenow', '40')
    expect(screen.getByText('30 min de 1h15')).toBeInTheDocument()
    expect(screen.getByText('45 min · Pesado · Bruno')).toBeInTheDocument()
    expect(screen.getByText(/Feita por/)).toHaveTextContent('Feita por A você · 30 min')
    await userEvent.click(screen.getByRole('button', { name: 'Voltar ao meu' }))
    expect(screen.getByRole('heading', { name: 'Oi, Ana' })).toBeInTheDocument()
  })

  it('concluir em um toque mostra o aviso e Desfazer chama a rota', async () => {
    const calls = renderHome()
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar Louça como feita' }))
    const toast = await screen.findByRole('status')
    expect(toast).toHaveTextContent('Louça: feita por você')
    expect(toast).toHaveTextContent('Contou 20 min (a média)')
    expect(calls.find((c) => c.path.endsWith('/complete'))?.body).toBeUndefined()
    await waitFor(() => expect(todayLoads(calls)).toBe(2))
    await userEvent.click(within(toast).getByRole('button', { name: 'Desfazer' }))
    await waitFor(() => expect(posts(calls)).toContain('POST /occurrences/t2/2026-12-15/undo'))
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
  })

  it('Ajustar abre a folha e salva o tempo', async () => {
    const calls = renderHome()
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar Louça como feita' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Ajustar' }))
    const sheet = screen.getByRole('dialog', { name: 'Quanto tempo levou?' })
    await userEvent.click(within(sheet).getByRole('button', { name: '45 min' }))
    await userEvent.click(within(sheet).getByRole('button', { name: 'Salvar 45 min' }))
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ duration: 45 }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('cada atrasada conclui a própria data', async () => {
    const calls = renderHome()
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar Regar as plantas de ontem como feita' }))
    await waitFor(() => expect(posts(calls)).toEqual(['POST /occurrences/t1/2026-12-14/complete']))
  })

  it('concluir no painel do outro', async () => {
    const calls = renderHome()
    await screen.findByText('Louça')
    await userEvent.click(screen.getByRole('button', { name: 'Ver painel de Bruno' }))
    await userEvent.click(screen.getByRole('button', { name: 'Marcar Limpar o banheiro como feita' }))
    await waitFor(() => expect(posts(calls)).toEqual(['POST /occurrences/t4/2026-12-15/complete']))
    expect(await screen.findByRole('status')).toHaveTextContent('Limpar o banheiro: feita por você')
  })

  it('folha de ações: textos, pular e passar', async () => {
    const calls = renderHome()
    await userEvent.click(await row('Louça'))
    let sheet = screen.getByRole('dialog', { name: 'Ações para Louça' })
    expect(sheet).toHaveTextContent('20 min · Leve · Alternada, vez de Ana')
    expect(sheet).toHaveTextContent('Conta 20 min, a média')
    expect(sheet).toHaveTextContent('Só esta vez. Na próxima, a vez volta para você.')
    expect(sheet).toHaveTextContent('Apaga só esta vez. Não conta horas; as próximas seguem.')
    await userEvent.click(within(sheet).getByRole('button', { name: /Pular esta vez/ }))
    await waitFor(() => expect(posts(calls)).toEqual(['POST /occurrences/t2/2026-12-15/skip']))
    expect(await screen.findByRole('status')).toHaveTextContent('Louça: pulada')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await userEvent.click(await row('Louça'))
    sheet = await screen.findByRole('dialog', { name: 'Ações para Louça' })
    await userEvent.click(within(sheet).getByRole('button', { name: /Passar para Bruno/ }))
    await waitFor(() => expect(posts(calls)).toContain('POST /occurrences/t2/2026-12-15/delegate'))
    expect(await screen.findByRole('status')).toHaveTextContent('Louça: passou para Bruno')
  })

  it('no painel do outro, passar é para mim', async () => {
    renderHome()
    await screen.findByText('Louça')
    await userEvent.click(screen.getByRole('button', { name: 'Ver painel de Bruno' }))
    await userEvent.click(await row('Limpar o banheiro'))
    const sheet = screen.getByRole('dialog', { name: 'Ações para Limpar o banheiro' })
    expect(within(sheet).getByRole('button', { name: /Passar para você/ })).toHaveTextContent('Só esta vez.')
  })

  it('a edição fica dentro das ações, em Ver e editar tarefa', async () => {
    renderHome()
    await userEvent.click(await row('Louça'))
    await userEvent.click(screen.getByRole('button', { name: /Ver e editar tarefa/ }))
    expect(screen.getByText('editar t2')).toBeInTheDocument()
  })

  it('erro na ação avisa', async () => {
    renderHome({ 'POST /occurrences/t2/2026-12-15/complete': () => jsonResponse(409, { error: 'x' }) })
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar Louça como feita' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Não deu certo. Tente de novo.')
  })

  it('dia vazio', async () => {
    renderHome({}, [])
    expect(await screen.findByText('Nada para hoje.')).toBeInTheDocument()
    expect(screen.getByText('Nada atrasado')).toBeInTheDocument()
    expect(screen.getByText('Seu dia: nada pendente')).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('erro ao carregar oferece tentar de novo', async () => {
    let fail = true
    renderHome({
      'GET /today': () => (fail ? jsonResponse(500, {}) : jsonResponse(200, { date: '2026-12-15', occurrences: todayOccs })),
    })
    expect(await screen.findByText('Não deu para carregar o dia.')).toBeInTheDocument()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('Louça')).toBeInTheDocument()
  })

  it('não tem mais o Sair (foi para Ajustes)', async () => {
    renderHome()
    await screen.findByText('Louça')
    expect(screen.queryByRole('button', { name: 'Sair' })).not.toBeInTheDocument()
  })

  it('mostra skeleton enquanto o dia carrega', async () => {
    renderHome()
    expect(screen.getByLabelText('Carregando')).toBeInTheDocument()
    await screen.findByText('Louça')
    expect(screen.queryByLabelText('Carregando')).not.toBeInTheDocument()
  })

  it('a linha fica concluindo durante a chamada, e até o dia novo chegar', async () => {
    const [post, reloaded] = [deferred(), deferred()]
    const answers = [todayOf(todayOccs), reloaded.response]
    const calls = renderHome({
      'GET /today': () => answers.shift()!,
      'POST /occurrences/t2/2026-12-15/complete': () => post.response,
    })
    const check = await screen.findByRole('button', { name: 'Marcar Louça como feita' })
    await userEvent.click(check)
    expect(check).toHaveClass('completing')
    expect(check).toBeDisabled()
    // até a resposta, a ocorrência ainda vai mudar: a linha não abre as ações
    await userEvent.click(await row('Louça'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    post.send(jsonResponse(200, { occurrence: {} }))
    await waitFor(() => expect(todayLoads(calls)).toBe(2))
    await act(async () => {})
    expect(check).toHaveClass('completing')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    reloaded.send(todayOf(todayOccs))
    expect(await screen.findByRole('status')).toHaveTextContent('Louça: feita por você')
    expect(check).not.toHaveClass('completing')
  })

  it('as ações da feita desfazem, mesmo feita pela outra pessoa', async () => {
    const calls = renderHome({ 'POST /occurrences/t5/2026-12-15/undo': () => jsonResponse(200, { occurrence: {} }) })
    await screen.findByText('Louça')
    await userEvent.click(screen.getByRole('button', { name: 'Ver painel de Bruno' }))
    await userEvent.click(await row('Aspirar a sala'))
    const sheet = screen.getByRole('dialog', { name: 'Ações para Aspirar a sala' })
    expect(sheet).toHaveTextContent('Feita por você · 30 min')
    await userEvent.click(within(sheet).getByRole('button', { name: /Desfazer/ }))
    await waitFor(() => expect(posts(calls)).toEqual(['POST /occurrences/t5/2026-12-15/undo']))
    expect(await screen.findByRole('status')).toHaveTextContent('Aspirar a sala: voltou a ficar pendente')
  })

  it('as ações da feita ajustam o tempo a partir do que contou', async () => {
    const calls = renderHome({ 'PATCH /occurrences/t3/2026-12-15': () => jsonResponse(200, { occurrence: {} }) })
    await userEvent.click(await row('Fazer o café'))
    await userEvent.click(screen.getByRole('button', { name: /Ajustar tempo/ }))
    const feita = await screen.findByRole('dialog', { name: 'Quanto tempo levou?' })
    expect(within(feita).getByTestId('feita-minutes')).toHaveTextContent('10')
    await userEvent.click(within(feita).getByRole('button', { name: 'Mais 5 minutos' }))
    await userEvent.click(within(feita).getByRole('button', { name: 'Salvar 15 min' }))
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ duration: 15 }))
  })

  describe('barra do dia', () => {
    const ok = () => jsonResponse(200, { occurrence: {} })
    const bar = () => screen.getByRole('progressbar')

    const festa = () => document.querySelector('.festa')
    const cafe = occ({ task_id: 't3', title: 'Fazer o café', status: 'done', done_by: 'user-a', duration: 10 })
    /** no meu dia, falta só a Louça */
    const almost = [occ({}), cafe]

    /** a API guarda o que muda: a recarga depois da ação já traz o dia novo */
    function renderDay(list = todayOccs, routes: Record<string, Handler> = {}) {
      let occs = list
      const change = (id: string, patch: Partial<Occ>) => () => {
        occs = occs.map((o) => (o.task_id === id ? { ...o, ...patch } : o))
        return ok()
      }
      const made = { status: 'done', done_by: 'user-a' } as const
      return renderHome({
        'GET /today': () => jsonResponse(200, { date: '2026-12-15', occurrences: occs }),
        'POST /occurrences/t2/2026-12-15/complete': change('t2', { ...made, duration: 20 }),
        'POST /occurrences/t4/2026-12-15/complete': change('t4', { ...made, duration: 45 }),
        'POST /occurrences/t2/2026-12-15/undo': change('t2', { status: 'pending', done_by: undefined, duration: undefined }),
        'POST /occurrences/t2/2026-12-15/skip': () => {
          occs = occs.filter((o) => o.task_id !== 't2')
          return ok()
        },
        'PATCH /occurrences/t3/2026-12-15': (c) => change('t3', c.body as Partial<Occ>)(),
        ...routes,
      })
    }

    it('concluir soma o tempo da tarefa', async () => {
      renderDay()
      await userEvent.click(await screen.findByRole('button', { name: 'Marcar Louça como feita' }))
      expect(await screen.findByText('30 min de 50 min')).toBeInTheDocument()
      expect(bar()).toHaveAttribute('aria-valuenow', '60')
    })

    it('ajustar o tempo de uma feita muda o feito e o total', async () => {
      renderDay()
      await userEvent.click(await row('Fazer o café'))
      await userEvent.click(screen.getByRole('button', { name: /Ajustar tempo/ }))
      const feita = await screen.findByRole('dialog', { name: 'Quanto tempo levou?' })
      await userEvent.click(within(feita).getByRole('button', { name: '30 min' }))
      await userEvent.click(within(feita).getByRole('button', { name: 'Salvar 30 min' }))
      expect(await screen.findByText('30 min de 1h10')).toBeInTheDocument()
      expect(bar()).toHaveAttribute('aria-valuenow', '43')
    })

    it('concluir a última fecha o dia com o efeito, e o Desfazer do aviso funciona durante ele', async () => {
      const calls = renderDay(almost)
      await userEvent.click(await screen.findByRole('button', { name: 'Marcar Louça como feita' }))
      expect(await screen.findByText('Seu dia completo!')).toBeInTheDocument()
      expect(festa()).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
      expect(await screen.findByText('10 min de 30 min')).toBeInTheDocument()
      expect(festa()).not.toBeInTheDocument()
      expect(posts(calls)).toEqual(['POST /occurrences/t2/2026-12-15/complete', 'POST /occurrences/t2/2026-12-15/undo'])
    })

    it('o dia da outra pessoa também, no painel dela', async () => {
      renderDay()
      await screen.findByText('Louça')
      await userEvent.click(screen.getByRole('button', { name: 'Ver painel de Bruno' }))
      await userEvent.click(screen.getByRole('button', { name: 'Marcar Limpar o banheiro como feita' }))
      expect(await screen.findByText('Dia de Bruno completo!')).toBeInTheDocument()
      expect(festa()).toBeInTheDocument()
    })

    it('pular a última enche a barra, sem efeito', async () => {
      renderDay(almost)
      await userEvent.click(await row('Louça'))
      await userEvent.click(screen.getByRole('button', { name: /Pular esta vez/ }))
      expect(await screen.findByText('Seu dia completo!')).toBeInTheDocument()
      expect(festa()).not.toBeInTheDocument()
    })

    it('abrir com o dia completo não tem efeito', async () => {
      renderDay([cafe])
      expect(await screen.findByText('Seu dia completo!')).toBeInTheDocument()
      expect(festa()).not.toBeInTheDocument()
    })

    it('a Feita que falha porque a outra pessoa fez antes não comemora', async () => {
      let list = almost
      renderDay(almost, {
        'GET /today': () => jsonResponse(200, { date: '2026-12-15', occurrences: list }),
        'POST /occurrences/t2/2026-12-15/complete': () => {
          list = [occ({ status: 'done', done_by: 'user-b', duration: 20 }), cafe]
          return jsonResponse(409, { error: 'x' })
        },
      })
      await userEvent.click(await screen.findByRole('button', { name: 'Marcar Louça como feita' }))
      expect(await screen.findByText('Seu dia completo!')).toBeInTheDocument()
      expect(festa()).not.toBeInTheDocument()
    })

    it('o dia que a outra pessoa fechou, na volta ao app, não comemora', async () => {
      let list = almost
      renderDay(almost, { 'GET /today': () => todayOf(list) })
      await screen.findByText('10 min de 30 min')
      list = [occ({ status: 'done', done_by: 'user-b', duration: 20 }), cafe]
      cameBack()
      expect(await screen.findByText('Seu dia completo!')).toBeInTheDocument()
      expect(festa()).not.toBeInTheDocument()
    })

    it('a Feita de um painel não comemora no outro', async () => {
      const bruno = occ({ task_id: 't4', title: 'Limpar o banheiro', assignee: 'user-b' })
      let list = [...almost, bruno]
      const post = deferred()
      renderDay(list, { 'GET /today': () => todayOf(list), 'POST /occurrences/t2/2026-12-15/complete': () => post.response })
      await userEvent.click(await screen.findByRole('button', { name: 'Marcar Louça como feita' }))
      await userEvent.click(screen.getByRole('button', { name: 'Ver painel de Bruno' }))
      // a mesma recarga traz a última de Bruno, que ele fez no aparelho dele
      list = [occ({ status: 'done', done_by: 'user-a', duration: 20 }), cafe, { ...bruno, status: 'done', done_by: 'user-b', duration: 45 }]
      post.send(ok())
      expect(await screen.findByText('Dia de Bruno completo!')).toBeInTheDocument()
      expect(festa()).not.toBeInTheDocument()
    })

    it('duas Feitas seguidas: a resposta velha que chega por último não cobre a nova', async () => {
      const made = { status: 'done', done_by: 'user-a' } as const
      const [louca, banheiro] = [occ({}), occ({ task_id: 't4', title: 'Limpar o banheiro' })]
      const [first, second] = [deferred(), deferred()]
      const answers = [todayOf([louca, banheiro]), first.response, second.response]
      const calls = renderDay([], { 'GET /today': () => answers.shift()! })
      await userEvent.click(await screen.findByRole('button', { name: 'Marcar Louça como feita' }))
      await waitFor(() => expect(todayLoads(calls)).toBe(2))
      await userEvent.click(screen.getByRole('button', { name: 'Marcar Limpar o banheiro como feita' }))
      await waitFor(() => expect(todayLoads(calls)).toBe(3))
      second.send(todayOf([{ ...louca, ...made, duration: 20 }, { ...banheiro, ...made, duration: 20 }]))
      expect(await screen.findByText('Seu dia completo!')).toBeInTheDocument()
      first.send(todayOf([{ ...louca, ...made, duration: 20 }, banheiro]))
      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Louça: feita por você'))
      expect(screen.getByText('Seu dia completo!')).toBeInTheDocument()
      expect(festa()).toBeInTheDocument()
    })

    it('trocar de painel tira o efeito, e voltar não o repete', async () => {
      renderDay([...almost, occ({ task_id: 't4', title: 'Limpar o banheiro', assignee: 'user-b' })])
      await userEvent.click(await screen.findByRole('button', { name: 'Marcar Louça como feita' }))
      await screen.findByText('Seu dia completo!')
      expect(festa()).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Ver painel de Bruno' }))
      expect(festa()).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Voltar ao meu' }))
      expect(screen.getByText('Seu dia completo!')).toBeInTheDocument()
      expect(festa()).not.toBeInTheDocument()
    })
  })

  describe('tarefa imprevista', () => {
    const path = '/occurrences/unplanned%3Au9/2026-12-15'
    const pending = occ({
      task_id: 'unplanned:u9', title: 'Lavar o tapete', assignee_mode: '', expected_duration: 40, effort: 'heavy',
      unplanned: true, actions: ['complete', 'delegate', 'delete'],
    })
    const done = occ({ ...pending, status: 'done', done_by: 'user-a', duration: 40, actions: undefined })
    const ok = () => jsonResponse(200, { occurrence: {} })
    const confirm = (...answers: boolean[]) => {
      const spy = vi.spyOn(window, 'confirm')
      for (const a of answers) spy.mockReturnValueOnce(a)
      return spy
    }
    afterEach(() => vi.restoreAllMocks())

    it('num dia futuro, a folha abre com o dono do painel e o dia da tela marcados', async () => {
      const calls = renderHome({
        'GET /tasks': () => jsonResponse(200, { tasks: [] }),
        'GET /day/2026-12-16': () => jsonResponse(200, { date: '2026-12-16', occurrences: [] }),
        'POST /unplanned': () => jsonResponse(201, { occurrence: {} }),
      })
      await screen.findByText('Louça')
      await userEvent.click(screen.getByRole('button', { name: 'Ver painel de Bruno' }))
      await userEvent.click(screen.getByRole('button', { name: 'Próximo dia' }))
      await screen.findByRole('region', { name: 'Amanhã' })
      await userEvent.click(screen.getByRole('button', { name: 'Imprevista' }))
      const sheet = screen.getByRole('dialog', { name: 'Tarefa imprevista' })
      expect(within(sheet).getByRole('button', { name: /Bruno/ })).toHaveAttribute('aria-pressed', 'true')
      const date = within(sheet).getByLabelText('Escolher a data')
      expect(date).toHaveValue('2026-12-16')
      expect(date).toHaveAttribute('min', '2026-12-15')
      await userEvent.type(screen.getByLabelText('Nome'), 'Lavar o tapete')
      await userEvent.click(screen.getByRole('radio', { name: 'Cozinha' }))
      await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
      expect(await screen.findByRole('status')).toHaveTextContent('Lavar o tapete: pendente para amanhã')
      expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ date: '2026-12-16', assignee: 'user-b' })
      expect(calls.filter((c) => c.path === '/day/2026-12-16')).toHaveLength(2)
    })

    it('adicionar recarrega o dia e avisa que ficou pendente, sem Desfazer', async () => {
      const calls = renderHome({
        'GET /tasks': () => jsonResponse(200, { tasks: [] }),
        'POST /unplanned': () => jsonResponse(201, { occurrence: { ...pending, due_date: '2026-12-16' } }),
      })
      await screen.findByText('Louça')
      await userEvent.click(screen.getByRole('button', { name: 'Imprevista' }))
      await userEvent.type(screen.getByLabelText('Nome'), 'Lavar o tapete')
      const date = screen.getByLabelText('Escolher a data')
      await userEvent.clear(date)
      await userEvent.type(date, '2026-12-16')
      await userEvent.click(screen.getByRole('radio', { name: 'Cozinha' }))
      await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
      const toast = await screen.findByRole('status')
      expect(toast).toHaveTextContent('Lavar o tapete: pendente para amanhã')
      expect(within(toast).queryByRole('button', { name: 'Desfazer' })).not.toBeInTheDocument()
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Tarefa imprevista' })).not.toBeInTheDocument())
      expect(todayLoads(calls)).toBe(2)
    })

    it('a pendente e a atrasada têm o selo', async () => {
      renderHome({}, [pending, occ({ ...pending, task_id: 'unplanned:u8', title: 'Trocar a lâmpada', due_date: '2026-12-14', overdue: true })])
      const hoje = within(await screen.findByRole('region', { name: 'Hoje' }))
      expect(hoje.getByText('Imprevista')).toBeInTheDocument()
      expect(hoje.getByText('40 min · Pesado · Ana')).toBeInTheDocument()
      expect(hoje.getByText('0 de 1 feita')).toBeInTheDocument()
      expect(within(screen.getByRole('region', { name: 'Atrasadas' })).getByText('Imprevista')).toBeInTheDocument()
    })

    it('as ações da pendente: feita, passar e excluir; sem pular nem editar', async () => {
      const calls = renderHome({ [`POST ${path}/delegate`]: ok }, [pending])
      await userEvent.click(await row('Lavar o tapete'))
      const sheet = screen.getByRole('dialog', { name: 'Ações para Lavar o tapete' })
      expect(within(sheet).getByRole('button', { name: /^Feita\s*Conta 40 min$/ })).toBeInTheDocument()
      expect(within(sheet).getByRole('button', { name: /^Excluir imprevista\s*Apaga de vez$/ })).toBeInTheDocument()
      expect(within(sheet).queryByRole('button', { name: /Pular/ })).not.toBeInTheDocument()
      expect(within(sheet).queryByRole('button', { name: /editar/ })).not.toBeInTheDocument()
      await userEvent.click(within(sheet).getByRole('button', { name: 'Passar para Bruno' }))
      await waitFor(() => expect(posts(calls)).toEqual([`POST ${path}/delegate`]))
      expect(await screen.findByRole('status')).toHaveTextContent('Lavar o tapete: passou para Bruno')
    })

    it('concluir conta o tempo dela, e Ajustar parte dele', async () => {
      const calls = renderHome({ [`POST ${path}/complete`]: ok, [`PATCH ${path}`]: ok }, [pending])
      await userEvent.click(await screen.findByRole('button', { name: 'Marcar Lavar o tapete como feita' }))
      const toast = await screen.findByRole('status')
      expect(toast).toHaveTextContent('Lavar o tapete: feita por você')
      expect(within(toast).getByText('Contou 40 min')).toBeInTheDocument()
      expect(within(toast).getByRole('button', { name: 'Desfazer' })).toBeInTheDocument()
      await userEvent.click(within(toast).getByRole('button', { name: 'Ajustar' }))
      const feita = await screen.findByRole('dialog', { name: 'Quanto tempo levou?' })
      expect(feita).toHaveTextContent('Lavar o tapete · contou 40 min')
      await userEvent.click(within(feita).getByRole('button', { name: 'Mais 5 minutos' }))
      await userEvent.click(within(feita).getByRole('button', { name: 'Salvar 45 min' }))
      await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ duration: 45 }))
    })

    it('desfazer a feita volta a pendente', async () => {
      const calls = renderHome({ [`POST ${path}/undo`]: ok }, [done])
      const hoje = within(await screen.findByRole('region', { name: 'Hoje' }))
      expect(hoje.getByText('Imprevista')).toBeInTheDocument()
      await userEvent.click(await row('Lavar o tapete'))
      const sheet = screen.getByRole('dialog', { name: 'Ações para Lavar o tapete' })
      expect(sheet).toHaveTextContent('Volta a ficar pendente e deixa de contar horas')
      await userEvent.click(within(sheet).getByRole('button', { name: /Desfazer/ }))
      await waitFor(() => expect(posts(calls)).toEqual([`POST ${path}/undo`]))
      expect(await screen.findByRole('status')).toHaveTextContent('Lavar o tapete: voltou a ficar pendente')
    })

    it.each([
      ['pendente', pending],
      ['feita', done],
    ])('excluir a %s pede confirmação; cancelar não chama nada', async (_, item) => {
      const asked = confirm(false, true)
      let list = [item]
      const calls = renderHome({
        'GET /today': () => jsonResponse(200, { date: '2026-12-15', occurrences: list }),
        [`DELETE ${path}`]: () => ((list = []), new Response(null, { status: 204 })),
      })
      await userEvent.click(await row('Lavar o tapete'))
      const remove = screen.getByRole('button', { name: /^Excluir imprevista\s*Apaga de vez$/ })
      await userEvent.click(remove)
      expect(asked).toHaveBeenLastCalledWith('Excluir esta imprevista? Não dá para desfazer.')
      expect(posts(calls)).toEqual([])
      expect(remove).toBeInTheDocument()
      await userEvent.click(remove)
      await waitFor(() => expect(posts(calls)).toEqual([`DELETE ${path}`]))
      expect(calls.find((c) => c.method === 'DELETE')?.query).toBe(`?status=${item.status}`)
      expect(await screen.findByRole('status')).toHaveTextContent('Lavar o tapete: excluída')
      await waitFor(() => expect(screen.queryByRole('button', { name: /^Lavar o tapete/ })).not.toBeInTheDocument())
    })

    it('se a outra pessoa concluiu antes, excluir a pendente não apaga: avisa e recarrega', async () => {
      confirm(true)
      let list = [pending]
      renderHome({
        'GET /today': () => jsonResponse(200, { date: '2026-12-15', occurrences: list }),
        [`DELETE ${path}`]: () => ((list = [{ ...done, done_by: 'user-b' }]), jsonResponse(409, { error: 'x' })),
      })
      await userEvent.click(await row('Lavar o tapete'))
      await userEvent.click(screen.getByRole('button', { name: /^Excluir imprevista/ }))
      expect(await screen.findByRole('status')).toHaveTextContent('Não deu certo. Tente de novo.')
      expect(await screen.findByText(/Feita por/)).toHaveTextContent('Bruno · 40 min')
    })

    it('a feita de uma tarefa não tem Excluir', async () => {
      renderHome()
      await userEvent.click(await row('Fazer o café'))
      expect(screen.getByRole('button', { name: /Desfazer/ })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Excluir/ })).not.toBeInTheDocument()
    })

    it('Ajustar fala do tempo que contou, sem média', async () => {
      renderHome({}, [done])
      await userEvent.click(await row('Lavar o tapete'))
      await userEvent.click(screen.getByRole('button', { name: /Ajustar tempo/ }))
      const feita = await screen.findByRole('dialog', { name: 'Quanto tempo levou?' })
      expect(feita).toHaveTextContent('Lavar o tapete · contou 40 min')
    })
  })

  describe('voltar ao app', () => {
    afterEach(() => {
      vi.useRealTimers()
      vi.restoreAllMocks()
    })

    it('recarrega o dia aberto; ir para o fundo não chama nada', async () => {
      let list = todayOccs
      const calls = renderHome({ 'GET /today': () => jsonResponse(200, { date: '2026-12-15', occurrences: list }) })
      await screen.findByText('Louça')
      list = []
      const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
      cameBack()
      expect(todayLoads(calls)).toBe(1)
      state.mockReturnValue('visible')
      cameBack()
      await waitFor(() => expect(screen.queryByText('Louça')).not.toBeInTheDocument())
      expect(todayLoads(calls)).toBe(2)
    })

    it('no mesmo dia, mantém o dia futuro que estava aberto', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-15T10:00:00-03:00'))
      const calls = renderHome({ 'GET /day/2026-12-16': () => jsonResponse(200, { date: '2026-12-16', occurrences: [] }) })
      await screen.findByText('Louça')
      await userEvent.click(screen.getByRole('button', { name: 'Próximo dia' }))
      await screen.findByRole('region', { name: 'Amanhã' })
      cameBack()
      await waitFor(() => expect(calls.filter((c) => c.path === '/day/2026-12-16')).toHaveLength(2))
      expect(screen.getByRole('region', { name: 'Amanhã' })).toBeInTheDocument()
    })

    it('se o dia virou, volta para Hoje, e a imprevista começa no dia novo', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-15T23:00:00-03:00'))
      let date = '2026-12-15'
      renderHome({
        'GET /today': () => jsonResponse(200, { date, occurrences: [] }),
        'GET /day/2026-12-16': () => jsonResponse(200, { date: '2026-12-16', occurrences: [] }),
        'GET /tasks': () => jsonResponse(200, { tasks: [] }),
      })
      await screen.findByText('Nada para hoje.')
      await userEvent.click(screen.getByRole('button', { name: 'Próximo dia' }))
      await screen.findByRole('region', { name: 'Amanhã' })
      date = '2026-12-16'
      vi.setSystemTime(new Date('2026-12-16T08:00:00-03:00'))
      cameBack()
      expect(await screen.findByRole('region', { name: 'Hoje' })).toBeInTheDocument()
      expect(await screen.findByText('Quarta, 16 de dezembro')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Imprevista' }))
      expect(screen.getByLabelText('Escolher a data')).toHaveValue('2026-12-16')
      expect(screen.getByLabelText('Escolher a data')).toHaveAttribute('min', '2026-12-16')
    })
  })

  it('mostra o ladrilho da categoria nas atrasadas, pendentes e feitas', async () => {
    renderHome({}, [
      occ({ task_id: 't1', title: 'Regar as plantas', due_date: '2026-12-14', overdue: true, category_id: 'c2' }),
      occ({ category_id: 'c1' }),
      occ({ task_id: 't3', title: 'Fazer o café', status: 'done', done_by: 'user-a', duration: 10, category_id: 'c1' }),
      occ({ task_id: 't6', title: 'Varrer' }),
    ])
    const tileOf = (title: string) => screen.getByText(title).closest('.late-row, .today-row')!.querySelector('.category-tile svg')
    expect(await screen.findByText('Louça')).toBeInTheDocument()
    expect(tileOf('Regar as plantas')).toHaveClass('lucide-washing-machine')
    expect(tileOf('Louça')).toHaveClass('lucide-chef-hat')
    expect(tileOf('Fazer o café')).toHaveClass('lucide-chef-hat')
    expect(tileOf('Varrer')).toBeNull()
    // o ladrilho fica fora do grupo que quebra linha (nome + selo): nome longo não o deixa sozinho em cima
    for (const title of ['Regar as plantas', 'Louça', 'Fazer o café']) {
      const tile = tileOf(title)!.closest('.category-tile')!
      expect(tile.parentElement).toHaveClass('name-line')
      expect(tile.closest('.today-name-row')).toBeNull()
    }
    // o nome da categoria vai só para o leitor de tela
    expect(screen.getByRole('button', { name: /^Cozinha.*Louça.*20 min · Leve · Alternada$/ })).toBeInTheDocument()
  })

  describe('próximos dias', () => {
    const tomorrow: Occ[] = [
      occ({ due_date: '2026-12-16', actions: ['complete', 'delegate', 'skip'] }),
      occ({ task_id: 't6', title: 'Trocar os lençóis', due_date: '2026-12-16', expected_duration: 30, ghost: true }),
      occ({ task_id: 't7', title: 'Varrer', due_date: '2026-12-16', assignee: 'user-b', actions: ['complete', 'delegate', 'skip'] }),
    ]
    const dayRoutes = (list = tomorrow) => ({
      'GET /day/2026-12-16': () => jsonResponse(200, { date: '2026-12-16', occurrences: list }),
      'POST /occurrences/t2/2026-12-16/complete': () => jsonResponse(200, { occurrence: {} }),
    })
    const dayNav = () => screen.getByRole('navigation', { name: 'Trocar de dia' })

    it('vai para amanhã e volta para Hoje', async () => {
      const calls = renderHome(dayRoutes())
      await screen.findByText('Louça')
      expect(within(dayNav()).getByText('Hoje')).toBeInTheDocument()
      expect(within(dayNav()).getByRole('button', { name: 'Dia anterior' })).toBeDisabled()

      await userEvent.click(within(dayNav()).getByRole('button', { name: 'Próximo dia' }))
      const amanha = await screen.findByRole('region', { name: 'Amanhã' })
      expect(within(dayNav()).getByText('Amanhã')).toBeInTheDocument()
      expect(screen.getByText('Quarta, 16 de dezembro')).toBeInTheDocument()
      expect(screen.getByText('2 tarefas amanhã · cerca de 50 min')).toBeInTheDocument()
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Atrasadas' })).not.toBeInTheDocument()
      expect(screen.queryByText('Nada atrasado')).not.toBeInTheDocument()
      expect(within(amanha).getByRole('button', { name: 'Marcar Louça como feita' })).toBeInTheDocument()
      expect(within(amanha).queryByText('Varrer')).not.toBeInTheDocument()
      expect(calls.filter((c) => c.path === '/day/2026-12-16')).toHaveLength(1)

      await userEvent.click(within(dayNav()).getByRole('button', { name: 'Dia anterior' }))
      expect(await screen.findByRole('region', { name: 'Hoje' })).toBeInTheDocument()
      expect(screen.getByRole('region', { name: 'Atrasadas' })).toBeInTheDocument()
      expect(screen.getByRole('progressbar', { name: 'Seu dia' })).toBeInTheDocument()
      await waitFor(() => expect(todayLoads(calls)).toBe(2))
    })

    it('tocar no nome do dia volta para Hoje, no mesmo painel', async () => {
      const days = Array.from({ length: 11 }, (_, i) => `2026-12-${16 + i}`)
      const calls = renderHome(
        Object.fromEntries(days.map((d) => [`GET /day/${d}`, () => jsonResponse(200, { date: d, occurrences: [] })])),
      )
      await screen.findByText('Louça')
      await userEvent.click(screen.getByRole('button', { name: 'Ver painel de Bruno' }))
      for (const _ of days) await userEvent.click(within(dayNav()).getByRole('button', { name: 'Próximo dia' }))
      const label = within(dayNav()).getByRole('button', { name: 'Sábado, 26/12, voltar para hoje' })
      expect(label).toHaveTextContent(/^Sábado, 26\/12$/)
      await userEvent.click(label)
      expect(await screen.findByRole('region', { name: 'Hoje' })).toBeInTheDocument()
      expect(within(dayNav()).getByText('Hoje')).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Bruno' })).toBeInTheDocument()
      await waitFor(() => expect(todayLoads(calls)).toBe(2))
    })

    it('Desfazer do aviso recarrega o dia aberto, não o da ação', async () => {
      const calls = renderHome({
        ...dayRoutes(),
        'POST /occurrences/t2/2026-12-16/undo': () => jsonResponse(200, { occurrence: {} }),
      })
      await screen.findByText('Louça')
      await userEvent.click(within(dayNav()).getByRole('button', { name: 'Próximo dia' }))
      const amanha = await screen.findByRole('region', { name: 'Amanhã' })
      await userEvent.click(within(amanha).getByRole('button', { name: 'Marcar Louça como feita' }))
      const toast = await screen.findByRole('status')
      await userEvent.click(within(dayNav()).getByRole('button', { name: 'Amanhã, voltar para hoje' }))
      await waitFor(() => expect(todayLoads(calls)).toBe(2))
      const dayLoads = calls.filter((c) => c.path === '/day/2026-12-16').length

      await userEvent.click(within(toast).getByRole('button', { name: 'Desfazer' }))
      await waitFor(() => expect(posts(calls)).toContain('POST /occurrences/t2/2026-12-16/undo'))
      await waitFor(() => expect(todayLoads(calls)).toBe(3))
      expect(calls.filter((c) => c.path === '/day/2026-12-16')).toHaveLength(dayLoads)
    })

    it('em Hoje, tocar no nome do dia não faz nada', async () => {
      const calls = renderHome()
      await screen.findByText('Louça')
      const label = within(dayNav()).getByRole('button', { name: 'Hoje' })
      expect(label).toBeDisabled()
      await userEvent.click(label)
      expect(screen.getByRole('region', { name: 'Hoje' })).toBeInTheDocument()
      expect(todayLoads(calls)).toBe(1)
    })

    it('fantasma: sem círculo, sem toque e com o indicador de previsão', async () => {
      renderHome(dayRoutes())
      await screen.findByText('Louça')
      await userEvent.click(within(dayNav()).getByRole('button', { name: 'Próximo dia' }))
      const amanha = await screen.findByRole('region', { name: 'Amanhã' })
      const name = within(amanha).getByText('Trocar os lençóis')
      const row = name.closest('.today-row') as HTMLElement
      expect(within(row).getByText('previsão')).toBeInTheDocument()
      expect(within(row).queryAllByRole('button')).toHaveLength(0)
      expect(within(amanha).queryByRole('button', { name: /Trocar os lençóis/ })).not.toBeInTheDocument()
      expect(within(row).queryByRole('link')).not.toBeInTheDocument()
      await userEvent.click(name)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('antecipar pelo círculo recarrega o dia futuro', async () => {
      let list = tomorrow
      const calls = renderHome({
        ...dayRoutes(),
        'GET /day/2026-12-16': () => jsonResponse(200, { date: '2026-12-16', occurrences: list }),
      })
      await screen.findByText('Louça')
      await userEvent.click(within(dayNav()).getByRole('button', { name: 'Próximo dia' }))
      const amanha = await screen.findByRole('region', { name: 'Amanhã' })
      list = tomorrow.slice(1)
      await userEvent.click(within(amanha).getByRole('button', { name: 'Marcar Louça como feita' }))
      await waitFor(() => expect(posts(calls)).toEqual(['POST /occurrences/t2/2026-12-16/complete']))
      expect(await screen.findByRole('status')).toHaveTextContent('Louça: feita por você')
      await waitFor(() => expect(within(amanha).queryByText('Louça')).not.toBeInTheDocument())
      expect(calls.filter((c) => c.path === '/day/2026-12-16')).toHaveLength(2)
    })

    it('as ações seguem o que o back permite', async () => {
      renderHome(dayRoutes([occ({ due_date: '2026-12-16', actions: ['delegate', 'skip'] })]))
      await screen.findByText('Louça')
      await userEvent.click(within(dayNav()).getByRole('button', { name: 'Próximo dia' }))
      const amanha = await screen.findByRole('region', { name: 'Amanhã' })
      expect(within(amanha).queryByRole('button', { name: 'Marcar Louça como feita' })).not.toBeInTheDocument()
      await userEvent.click(within(amanha).getByRole('button', { name: /^Louça/ }))
      const sheet = screen.getByRole('dialog', { name: 'Ações para Louça' })
      expect(within(sheet).queryByRole('button', { name: /^Feita/ })).not.toBeInTheDocument()
      expect(within(sheet).getByRole('button', { name: /Passar para Bruno/ })).toBeInTheDocument()
      expect(within(sheet).getByRole('button', { name: /Pular esta vez/ })).toBeInTheDocument()
    })

    it('trocar de painel mantém o dia', async () => {
      renderHome(dayRoutes())
      await screen.findByText('Louça')
      await userEvent.click(within(dayNav()).getByRole('button', { name: 'Próximo dia' }))
      await screen.findByRole('region', { name: 'Amanhã' })
      await userEvent.click(screen.getByRole('button', { name: 'Ver painel de Bruno' }))
      expect(within(dayNav()).getByText('Amanhã')).toBeInTheDocument()
      expect(screen.getByText('Varrer')).toBeInTheDocument()
      expect(screen.getByText('1 tarefa amanhã · cerca de 20 min')).toBeInTheDocument()
    })

    it('dia futuro vazio', async () => {
      renderHome(dayRoutes([]))
      await screen.findByText('Louça')
      await userEvent.click(within(dayNav()).getByRole('button', { name: 'Próximo dia' }))
      expect(await screen.findByText('Nada previsto.')).toBeInTheDocument()
      expect(screen.getByText('Nada previsto amanhã')).toBeInTheDocument()
    })
  })

  it('a antecipada aparece nas feitas de hoje com a data prevista', async () => {
    renderHome({}, [occ({ task_id: 't8', title: 'Lavar o carro', due_date: '2026-12-19', status: 'done', done_by: 'user-a', duration: 40 })])
    const hoje = await screen.findByRole('region', { name: 'Hoje' })
    expect(within(hoje).getByText('adiantada de sábado, 19/12')).toBeInTheDocument()
  })
})
