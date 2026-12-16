import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import Home from './Home'
import { UsersProvider } from '../lib/users'
import { loadSession, saveSession } from '../lib/session'
import { userB, users } from '../test-utils'

function renderHome() {
  saveSession({ token: 'tok', user: userB })
  return render(
    <MemoryRouter>
      <UsersProvider me={userB} initialUsers={users}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<p>tela de login</p>} />
        </Routes>
      </UsersProvider>
    </MemoryRouter>,
  )
}

describe('Home', () => {
  it('cumprimenta pelo nome e mostra a inicial na cor da pessoa', () => {
    renderHome()
    expect(screen.getByRole('heading', { name: 'Oi, Bruno' })).toBeInTheDocument()
    const avatar = screen.getByText('B')
    expect(avatar).toHaveStyle({ background: '#B4492A', color: '#FFFFFF' })
    expect(screen.getByRole('banner')).toHaveStyle({ background: '#FBE6DE' })
  })

  it('Sair limpa a sessão e volta ao login', async () => {
    renderHome()
    await userEvent.click(screen.getByRole('button', { name: 'Sair' }))
    expect(loadSession()).toBeNull()
    expect(screen.getByText('tela de login')).toBeInTheDocument()
  })
})
