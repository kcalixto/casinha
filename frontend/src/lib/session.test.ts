import { describe, expect, it } from 'vitest'
import { clearSession, loadSession, saveSession, updateUser } from './session'
import { userA, userB } from '../test-utils'

describe('session', () => {
  it('começa vazia', () => {
    expect(loadSession()).toBeNull()
  })

  it('guarda e lê token e usuário', () => {
    saveSession({ token: 't1', user: userA })
    expect(loadSession()).toEqual({ token: 't1', user: userA })
  })

  it('limpa', () => {
    saveSession({ token: 't1', user: userA })
    clearSession()
    expect(loadSession()).toBeNull()
  })

  it('ignora conteúdo corrompido', () => {
    localStorage.setItem('casinha.session', '{lixo')
    expect(loadSession()).toBeNull()
    localStorage.setItem('casinha.session', '{"token":"x"}')
    expect(loadSession()).toBeNull()
  })

  it('atualiza só o usuário', () => {
    saveSession({ token: 't1', user: userA })
    updateUser(userB)
    expect(loadSession()).toEqual({ token: 't1', user: userB })
  })
})
