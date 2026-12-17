import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import Avisos from './Avisos'
import { UsersProvider } from '../lib/users'
import { getOnboarding } from '../lib/install'
import { saveSession } from '../lib/session'
import { fakePush, jsonResponse, mockApi, setPlatform, setStandalone, userA, userB, users } from '../test-utils'

function renderAvisos(me = userA) {
  saveSession({ token: 'tok', user: me })
  return render(
    <MemoryRouter initialEntries={['/avisos']}>
      <UsersProvider me={me} initialUsers={users}>
        <Routes>
          <Route path="/avisos" element={<Avisos />} />
          <Route path="/" element={<p>tela inicial</p>} />
        </Routes>
      </UsersProvider>
    </MemoryRouter>,
  )
}

const okApi = () => mockApi({ 'POST /push/subscriptions': () => new Response(null, { status: 204 }) })

describe('Avisos', () => {
  it('mostra o passo 2 de 2 e o exemplo com o nome da outra pessoa', () => {
    setPlatform('android')
    fakePush()
    renderAvisos(userA)
    expect(screen.getByText('Passo 2 de 2')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Quer saber quando surgir tarefa nova?' })).toBeInTheDocument()
    expect(screen.getByText('Bruno cadastrou: Limpar a geladeira')).toBeInTheDocument()
    expect(screen.getByText('Exemplo de aviso')).toBeInTheDocument()
  })

  it('para a outra pessoa, o exemplo traz o nome de quem está do outro lado', () => {
    setPlatform('android')
    fakePush()
    renderAvisos(userB)
    expect(screen.getByText('Ana cadastrou: Limpar a geladeira')).toBeInTheDocument()
  })

  it('"Ativar avisos" pede permissão, inscreve e vai para a Hoje', async () => {
    setPlatform('android')
    const { notification } = fakePush()
    const calls = okApi()
    renderAvisos()
    await userEvent.click(screen.getByRole('button', { name: 'Ativar avisos' }))
    expect(await screen.findByText('tela inicial')).toBeInTheDocument()
    expect(notification.requestPermission).toHaveBeenCalled()
    expect(calls).toEqual([expect.objectContaining({ method: 'POST', path: '/push/subscriptions' })])
    expect(getOnboarding().pushAsked).toBe(true)
  })

  it('negar a permissão mostra um aviso curto e segue para a Hoje', async () => {
    setPlatform('android')
    fakePush({ answer: 'denied' })
    okApi()
    renderAvisos()
    await userEvent.click(screen.getByRole('button', { name: 'Ativar avisos' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Tudo bem, sem avisos.')
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByText('tela inicial')).toBeInTheDocument()
    expect(getOnboarding().pushAsked).toBe(true)
  })

  it('erro ao gravar a inscrição fica na tela com um aviso', async () => {
    setPlatform('android')
    fakePush()
    mockApi({ 'POST /push/subscriptions': () => jsonResponse(500, { error: 'x' }) })
    renderAvisos()
    await userEvent.click(screen.getByRole('button', { name: 'Ativar avisos' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não deu para ativar agora. Tente de novo.')
    expect(screen.getByRole('button', { name: 'Ativar avisos' })).toBeEnabled()
  })

  it('"Agora não" grava o flag e vai para a Hoje', async () => {
    setPlatform('android')
    fakePush()
    renderAvisos()
    await userEvent.click(screen.getByRole('button', { name: 'Agora não' }))
    expect(screen.getByText('tela inicial')).toBeInTheDocument()
    expect(getOnboarding().pushAsked).toBe(true)
  })

  it('iPhone fora do app instalado pede para abrir pelo ícone', async () => {
    setPlatform('iphone')
    fakePush()
    renderAvisos()
    expect(screen.getByText('Abra a Casinha pelo ícone na tela de início e entre de novo para ativar os avisos.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ativar avisos' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Entendi' }))
    expect(screen.getByText('tela inicial')).toBeInTheDocument()
  })

  it('iPhone no app instalado pode ativar', () => {
    setPlatform('iphone')
    setStandalone(true)
    fakePush()
    renderAvisos()
    expect(screen.getByRole('button', { name: 'Ativar avisos' })).toBeInTheDocument()
  })

  it('navegador sem push explica e segue', async () => {
    setPlatform('android')
    renderAvisos()
    expect(screen.getByText('Este navegador não recebe avisos.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Entendi' }))
    expect(screen.getByText('tela inicial')).toBeInTheDocument()
  })
})
