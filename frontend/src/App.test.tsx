import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from './App'
import { loadSession, saveSession } from './lib/session'
import { jsonResponse, mockFetch, userA } from './test-utils'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  )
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
    const fetch = mockFetch(jsonResponse(200, { user: renamed }))
    renderAt('/')
    expect(screen.getByRole('heading', { name: 'Oi, Ana' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Oi, Aninha' })).toBeInTheDocument()
    expect(fetch.mock.calls[0][0]).toBe('http://api.test/me')
    expect(loadSession()?.user).toEqual(renamed)
  })

  it('token recusado pelo /me volta ao login', async () => {
    saveSession({ token: 'velho', user: userA })
    mockFetch(jsonResponse(401, { error: 'não autenticado' }))
    renderAt('/')
    expect(await screen.findByLabelText('Sua senha')).toBeInTheDocument()
  })

  it('com sessão, /login vai para a Home', () => {
    saveSession({ token: 'tok', user: userA })
    mockFetch(jsonResponse(200, { user: userA }))
    renderAt('/login')
    expect(screen.getByRole('heading', { name: 'Oi, Ana' })).toBeInTheDocument()
  })

  it('rota desconhecida cai na Home (ou no login)', () => {
    mockFetch()
    renderAt('/qualquer')
    expect(screen.getByLabelText('Sua senha')).toBeInTheDocument()
  })
})
