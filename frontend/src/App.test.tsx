import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from './App'
import { loadSession, saveSession } from './lib/session'
import { jsonResponse, mockApi, mockFetch, userA, users } from './test-utils'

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
})
