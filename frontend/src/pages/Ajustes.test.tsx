import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import Ajustes from './Ajustes'
import { UsersProvider } from '../lib/users'
import { loadSession, saveSession } from '../lib/session'
import { getOnboarding, setOnboarding } from '../lib/install'
import { fakePush, fakeSubscription, mockApi, setPlatform, setStandalone, userB, users } from '../test-utils'

function renderAjustes() {
  saveSession({ token: 'tok', user: userB })
  render(
    <MemoryRouter initialEntries={['/ajustes']}>
      <UsersProvider me={userB} initialUsers={users}>
        <Routes>
          <Route path="/ajustes" element={<Ajustes />} />
          <Route path="/ajustes/historico" element={<p>página de histórico</p>} />
          <Route path="/login" element={<p>tela de login</p>} />
          <Route path="/avisos" element={<p>pedido de avisos</p>} />
          <Route path="/instalar" element={<p>guia de instalação</p>} />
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

  it('Sair cancela a inscrição de push e zera a pergunta dos avisos', async () => {
    setPlatform('android')
    const sub = fakeSubscription()
    fakePush({ permission: 'granted', subscription: sub })
    const calls = mockApi({ 'DELETE /push/subscriptions': () => new Response(null, { status: 204 }) })
    setOnboarding({ installSkipped: true, pushAsked: true })
    renderAjustes()
    await userEvent.click(screen.getByRole('button', { name: 'Sair' }))
    expect(screen.getByText('tela de login')).toBeInTheDocument()
    await vi.waitFor(() => expect(calls).toEqual([expect.objectContaining({ method: 'DELETE', path: '/push/subscriptions' })]))
    expect(sub.unsubscribe).toHaveBeenCalled()
    expect(getOnboarding()).toEqual({ installSkipped: true, pushAsked: false })
  })

  describe('linha de avisos', () => {
    it('ativados: o toque desativa', async () => {
      setPlatform('android')
      setStandalone(true)
      const sub = fakeSubscription()
      fakePush({ permission: 'granted', subscription: sub })
      const calls = mockApi({ 'DELETE /push/subscriptions': () => new Response(null, { status: 204 }) })
      renderAjustes()
      const row = await screen.findByRole('button', { name: /Avisos de tarefa nova.*Ativados/ })
      await userEvent.click(row)
      expect(await screen.findByRole('link', { name: /Avisos de tarefa nova.*Desativados/ })).toBeInTheDocument()
      expect(sub.unsubscribe).toHaveBeenCalled()
      expect(calls).toEqual([expect.objectContaining({ method: 'DELETE' })])
    })

    it('desativados: o toque abre o pedido de avisos', async () => {
      setPlatform('android')
      setStandalone(true)
      fakePush({ permission: 'default' })
      renderAjustes()
      await userEvent.click(await screen.findByRole('link', { name: /Avisos de tarefa nova.*Desativados/ }))
      expect(screen.getByText('pedido de avisos')).toBeInTheDocument()
    })

    it('bloqueados: o toque explica como liberar', async () => {
      setPlatform('android')
      setStandalone(true)
      fakePush({ permission: 'denied' })
      renderAjustes()
      const row = await screen.findByRole('button', { name: /Avisos de tarefa nova.*Bloqueados no celular/ })
      expect(row).toHaveAttribute('aria-expanded', 'false')
      await userEvent.click(row)
      expect(row).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText(/libere os avisos da Casinha nos ajustes do celular/)).toBeInTheDocument()
    })

    it('iPhone no Safari: o toque abre o guia de instalação', async () => {
      setPlatform('iphone')
      fakePush()
      renderAjustes()
      await userEvent.click(await screen.findByRole('link', { name: /Avisos de tarefa nova.*Instale o app para receber/ }))
      expect(screen.getByText('guia de instalação')).toBeInTheDocument()
    })

    it('navegador sem push diz que não recebe', async () => {
      setPlatform('android')
      renderAjustes()
      expect(await screen.findByText('Este navegador não recebe avisos')).toBeInTheDocument()
    })
  })

  describe('linha de instalar', () => {
    it('fora do app instalado, leva ao guia', async () => {
      setPlatform('android')
      renderAjustes()
      await userEvent.click(screen.getByRole('link', { name: /Instalar o app/ }))
      expect(screen.getByText('guia de instalação')).toBeInTheDocument()
    })

    it('no app instalado, some', () => {
      setPlatform('android')
      setStandalone(true)
      renderAjustes()
      expect(screen.queryByRole('link', { name: /Instalar o app/ })).not.toBeInTheDocument()
    })
  })
})

describe('Ajustes, categorias', () => {
  it('a linha Categorias vem logo abaixo dos avisos e leva à lista', async () => {
    fakePush({ permission: 'default' })
    render(
      <MemoryRouter initialEntries={['/ajustes']}>
        <UsersProvider me={userB} initialUsers={users}>
          <Routes>
            <Route path="/ajustes" element={<Ajustes />} />
            <Route path="/ajustes/categorias" element={<p>lista de categorias</p>} />
          </Routes>
        </UsersProvider>
      </MemoryRouter>,
    )
    const row = await screen.findByRole('link', { name: /Categorias/ })
    const avisos = await screen.findByText('Avisos de tarefa nova')
    const prev = row.previousElementSibling
    expect(prev?.contains(avisos)).toBe(true)
    await userEvent.click(row)
    expect(screen.getByText('lista de categorias')).toBeInTheDocument()
  })
})
