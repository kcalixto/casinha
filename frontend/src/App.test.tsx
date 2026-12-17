import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AppRoutes } from './App'
import { loadSession, saveSession } from './lib/session'
import { fakePush, fakeSubscription, jsonResponse, mockApi, mockFetch, setPlatform, userA, users } from './test-utils'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  )
}

function api(me = userA) {
  return mockApi({
    'GET /me': () => jsonResponse(200, { user: me }),
    'GET /users': () => jsonResponse(200, { users }),
    'GET /tasks': () => jsonResponse(200, { tasks: [] }),
  })
}

describe('rotas', () => {
  it('sem sessão manda para o login', () => {
    mockFetch()
    renderAt('/')
    expect(screen.getByLabelText('Sua senha')).toBeInTheDocument()
  })

  it('com sessão abre a Home e revalida com /me', async () => {
    saveSession({ token: 'tok', user: userA })
    const renamed = { ...userA, name: 'Aninha' }
    const calls = api(renamed)
    renderAt('/')
    expect(screen.getByRole('heading', { name: 'Oi, Ana' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Oi, Aninha' })).toBeInTheDocument()
    expect(calls.some((c) => c.path === '/me')).toBe(true)
    expect(loadSession()?.user).toEqual(renamed)
  })

  it('token recusado pelo /me volta ao login', async () => {
    saveSession({ token: 'velho', user: userA })
    mockApi({
      'GET /me': () => jsonResponse(401, { error: 'não autenticado' }),
      'GET /users': () => jsonResponse(401, { error: 'não autenticado' }),
    })
    renderAt('/')
    expect(await screen.findByLabelText('Sua senha')).toBeInTheDocument()
  })

  it('com sessão, /login vai para a Home', () => {
    saveSession({ token: 'tok', user: userA })
    api()
    renderAt('/login')
    expect(screen.getByRole('heading', { name: 'Oi, Ana' })).toBeInTheDocument()
  })

  it('rota desconhecida cai na Home (ou no login)', () => {
    mockFetch()
    renderAt('/qualquer')
    expect(screen.getByLabelText('Sua senha')).toBeInTheDocument()
  })

  it('barra inferior navega entre Hoje, Tarefas e Horas', async () => {
    saveSession({ token: 'tok', user: userA })
    api()
    renderAt('/')
    await userEvent.click(screen.getByRole('link', { name: 'Tarefas' }))
    expect(await screen.findByText('Nenhuma tarefa ainda.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Horas' }))
    expect(screen.getByRole('heading', { name: 'Horas' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Hoje' }))
    expect(screen.getByRole('heading', { name: 'Oi, Ana' })).toBeInTheDocument()
  })

  it('o formulário de tarefa não tem barra inferior', () => {
    saveSession({ token: 'tok', user: userA })
    api()
    renderAt('/tarefas/nova')
    expect(screen.getByRole('heading', { name: 'Nova tarefa' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Principal' })).not.toBeInTheDocument()
  })

  it('o guia de instalação e o pedido de avisos ficam sem barra inferior', async () => {
    saveSession({ token: 'tok', user: userA })
    setPlatform('android')
    api()
    renderAt('/instalar')
    expect(screen.getByText('Passo 1 de 2')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Principal' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Já instalei' }))
    expect(screen.getByText('Passo 2 de 2')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Principal' })).not.toBeInTheDocument()
  })

  it('sem sessão, o guia de instalação manda para o login', () => {
    mockFetch()
    renderAt('/instalar')
    expect(screen.getByLabelText('Sua senha')).toBeInTheDocument()
  })

  it('depois do /me, regrava a inscrição de push uma vez', async () => {
    saveSession({ token: 'tok', user: userA })
    setPlatform('android')
    fakePush({ permission: 'granted', subscription: fakeSubscription() })
    const calls = mockApi({
      'GET /me': () => jsonResponse(200, { user: userA }),
      'GET /users': () => jsonResponse(200, { users }),
      'POST /push/subscriptions': () => new Response(null, { status: 204 }),
    })
    renderAt('/ajustes')
    await vi.waitFor(() => expect(calls.filter((c) => c.path === '/push/subscriptions')).toHaveLength(1))
    expect(calls.findIndex((c) => c.path === '/me')).toBeLessThan(calls.findIndex((c) => c.path === '/push/subscriptions'))
  })

  it('erro ao regravar a inscrição não atrapalha a tela', async () => {
    saveSession({ token: 'tok', user: userA })
    setPlatform('android')
    fakePush({ permission: 'granted', subscription: fakeSubscription() })
    const calls = mockApi({
      'GET /me': () => jsonResponse(200, { user: userA }),
      'GET /users': () => jsonResponse(200, { users }),
      'POST /push/subscriptions': () => jsonResponse(500, { error: 'x' }),
    })
    renderAt('/ajustes')
    await vi.waitFor(() => expect(calls.some((c) => c.path === '/push/subscriptions')).toBe(true))
    expect(screen.getByRole('heading', { name: 'Ajustes' })).toBeInTheDocument()
  })
})
