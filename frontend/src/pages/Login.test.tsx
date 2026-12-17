import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import Login from './Login'
import { loadSession } from '../lib/session'
import { setOnboarding } from '../lib/install'
import { fakePush, jsonResponse, mockFetch, setPlatform, setStandalone, userA } from '../test-utils'

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<p>tela inicial</p>} />
        <Route path="/instalar" element={<p>guia de instalação</p>} />
        <Route path="/avisos" element={<p>pedido de avisos</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('Login', () => {
  it('mostra os textos da tela', () => {
    renderLogin()
    expect(screen.getByRole('heading', { name: 'Casinha' })).toBeInTheDocument()
    expect(screen.getByText('As tarefas da casa, divididas com carinho.')).toBeInTheDocument()
    expect(screen.getByLabelText('Sua senha')).toHaveAttribute('type', 'password')
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument()
  })

  it('na primeira vez, fora do app instalado, vai para o guia de instalação', async () => {
    mockFetch(jsonResponse(200, { token: 'tok', user: userA }))
    renderLogin()
    await userEvent.type(screen.getByLabelText('Sua senha'), 'segredo{Enter}')
    expect(await screen.findByText('guia de instalação')).toBeInTheDocument()
  })

  it('no app instalado, sem ter respondido aos avisos, vai para o pedido de avisos', async () => {
    setPlatform('android')
    setStandalone(true)
    fakePush()
    mockFetch(jsonResponse(200, { token: 'tok', user: userA }))
    renderLogin()
    await userEvent.type(screen.getByLabelText('Sua senha'), 'segredo{Enter}')
    expect(await screen.findByText('pedido de avisos')).toBeInTheDocument()
  })

  it('com a senha certa guarda a sessão e vai para a tela inicial', async () => {
    setOnboarding({ installSkipped: true, pushAsked: true })
    mockFetch(jsonResponse(200, { token: 'tok', user: userA }))
    renderLogin()
    await userEvent.type(screen.getByLabelText('Sua senha'), 'segredo{Enter}')
    expect(await screen.findByText('tela inicial')).toBeInTheDocument()
    expect(loadSession()).toEqual({ token: 'tok', user: userA })
  })

  it('com a senha errada mostra o erro e fica na tela', async () => {
    mockFetch(jsonResponse(401, { error: 'senha incorreta' }))
    renderLogin()
    await userEvent.type(screen.getByLabelText('Sua senha'), 'errada')
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Senha incorreta.')
    expect(loadSession()).toBeNull()
    expect(screen.getByLabelText('Sua senha')).toHaveValue('')
  })

  it('sem conexão mostra aviso próprio', async () => {
    const fetch = mockFetch()
    fetch.mockRejectedValueOnce(new TypeError('offline'))
    renderLogin()
    await userEvent.type(screen.getByLabelText('Sua senha'), 'x{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('Não deu para entrar agora. Tente de novo.')
  })

  it('não envia com o campo vazio', async () => {
    const fetch = mockFetch()
    renderLogin()
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(fetch).not.toHaveBeenCalled()
  })

  it('desabilita o botão enquanto envia', async () => {
    setOnboarding({ installSkipped: true })
    let resolve!: (r: Response) => void
    mockFetch(new Promise<Response>((r) => (resolve = r)))
    renderLogin()
    await userEvent.type(screen.getByLabelText('Sua senha'), 'segredo{Enter}')
    expect(screen.getByRole('button', { name: 'Entrando…' })).toBeDisabled()
    expect(document.querySelector('.btn-primary .spinner')).not.toBeNull()
    resolve(jsonResponse(200, { token: 'tok', user: userA }))
    expect(await screen.findByText('tela inicial')).toBeInTheDocument()
  })
})
