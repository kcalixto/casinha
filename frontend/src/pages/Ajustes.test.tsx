import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import Ajustes from './Ajustes'
import { UsersProvider } from '../lib/users'
import { loadSession, saveSession } from '../lib/session'
import { userB, users } from '../test-utils'

function renderAjustes() {
  saveSession({ token: 'tok', user: userB })
  render(
    <MemoryRouter initialEntries={['/ajustes']}>
      <UsersProvider me={userB} initialUsers={users}>
        <Routes>
          <Route path="/ajustes" element={<Ajustes />} />
          <Route path="/ajustes/historico" element={<p>página de histórico</p>} />
          <Route path="/login" element={<p>tela de login</p>} />
        </Routes>
      </UsersProvider>
    </MemoryRouter>,
  )
}

describe('Ajustes', () => {
  it('mostra quem entrou', () => {
    renderAjustes()
    expect(screen.getByRole('heading', { name: 'Ajustes' })).toBeInTheDocument()
    expect(screen.getByText('Bruno')).toBeInTheDocument()
    expect(screen.getByText('Você entrou com a sua senha.')).toBeInTheDocument()
  })

  it('leva ao histórico', async () => {
    renderAjustes()
    await userEvent.click(screen.getByRole('link', { name: /Histórico de tarefas/ }))
    expect(screen.getByText('página de histórico')).toBeInTheDocument()
  })

  it('Sair limpa a sessão e volta ao login', async () => {
    renderAjustes()
    await userEvent.click(screen.getByRole('button', { name: 'Sair' }))
    expect(loadSession()).toBeNull()
    expect(screen.getByText('tela de login')).toBeInTheDocument()
  })
})
