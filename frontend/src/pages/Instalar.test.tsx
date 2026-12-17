import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Instalar from './Instalar'
import { UsersProvider } from '../lib/users'
import { getOnboarding, startInstallCapture } from '../lib/install'
import { setPlatform, userA, users } from '../test-utils'

function renderInstalar() {
  return render(
    <MemoryRouter initialEntries={['/instalar']}>
      <UsersProvider me={userA} initialUsers={users}>
        <Routes>
          <Route path="/instalar" element={<Instalar />} />
          <Route path="/avisos" element={<p>tela de avisos</p>} />
          <Route path="/" element={<p>tela inicial</p>} />
        </Routes>
      </UsersProvider>
    </MemoryRouter>,
  )
}

function firePrompt(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
    prompt: () => Promise<void>
    userChoice: Promise<{ outcome: string }>
  }
  event.prompt = vi.fn(() => Promise.resolve())
  event.userChoice = Promise.resolve({ outcome })
  act(() => {
    window.dispatchEvent(event)
  })
  return event
}

describe('Instalar', () => {
  let stop: () => void
  beforeEach(() => {
    stop = startInstallCapture()
  })
  afterEach(() => stop())

  it('mostra o passo 1 de 2', () => {
    setPlatform('android')
    renderInstalar()
    expect(screen.getByText('Passo 1 de 2')).toBeInTheDocument()
  })

  it('no iPhone abre os passos do Safari', () => {
    setPlatform('iphone')
    renderInstalar()
    expect(screen.getByRole('heading', { name: 'Coloque a Casinha na tela de início' })).toBeInTheDocument()
    expect(screen.getByText('iPhone · Safari')).toBeInTheDocument()
    expect(screen.getByText('Toque em Compartilhar')).toBeInTheDocument()
    expect(screen.getByText('Escolha “Adicionar à Tela de Início”')).toBeInTheDocument()
    expect(screen.getByText('Abra pelo novo ícone')).toBeInTheDocument()
    expect(screen.getByText('Compartilhar fica aqui embaixo')).toBeInTheDocument()
  })

  it('no Android abre o guia do Chrome, com os passos manuais', () => {
    setPlatform('android')
    renderInstalar()
    expect(screen.getByRole('heading', { name: 'Instale a Casinha no celular' })).toBeInTheDocument()
    expect(screen.getByText('Android · Chrome')).toBeInTheDocument()
    expect(screen.getByText('Pelo menu do Chrome')).toBeInTheDocument()
    expect(screen.getByText('Toque no menu do Chrome')).toBeInTheDocument()
  })

  it('troca entre iPhone e Android pelo link', async () => {
    setPlatform('android')
    renderInstalar()
    await userEvent.click(screen.getByRole('button', { name: 'Uso iPhone' }))
    expect(screen.getByText('iPhone · Safari')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Uso Android' }))
    expect(screen.getByText('Android · Chrome')).toBeInTheDocument()
  })

  it('o botão "Instalar app" só aparece com o pedido do Chrome capturado', () => {
    setPlatform('android')
    renderInstalar()
    expect(screen.queryByRole('button', { name: 'Instalar app' })).not.toBeInTheDocument()
    firePrompt()
    expect(screen.getByRole('button', { name: 'Instalar app' })).toBeInTheDocument()
    expect(screen.getByText('O botão não apareceu?')).toBeInTheDocument()
  })

  it('"Instalar app" abre o pedido e, aceito, segue para os avisos', async () => {
    setPlatform('android')
    renderInstalar()
    const event = firePrompt('accepted')
    await userEvent.click(screen.getByRole('button', { name: 'Instalar app' }))
    expect(event.prompt).toHaveBeenCalled()
    expect(await screen.findByText('tela de avisos')).toBeInTheDocument()
  })

  it('recusado no Chrome, fica no guia', async () => {
    setPlatform('android')
    renderInstalar()
    firePrompt('dismissed')
    await userEvent.click(screen.getByRole('button', { name: 'Instalar app' }))
    expect(screen.getByRole('heading', { name: 'Instale a Casinha no celular' })).toBeInTheDocument()
  })

  it('appinstalled segue para os avisos', async () => {
    setPlatform('android')
    renderInstalar()
    act(() => {
      window.dispatchEvent(new Event('appinstalled'))
    })
    expect(await screen.findByText('tela de avisos')).toBeInTheDocument()
  })

  it('"Já instalei" vai para os avisos', async () => {
    setPlatform('iphone')
    renderInstalar()
    await userEvent.click(screen.getByRole('button', { name: 'Já instalei' }))
    expect(screen.getByText('tela de avisos')).toBeInTheDocument()
  })

  it('"Fazer isso depois" grava o flag e vai para a Hoje', async () => {
    setPlatform('android')
    renderInstalar()
    await userEvent.click(screen.getByRole('button', { name: 'Fazer isso depois' }))
    expect(screen.getByText('tela inicial')).toBeInTheDocument()
    expect(getOnboarding().installSkipped).toBe(true)
  })
})
