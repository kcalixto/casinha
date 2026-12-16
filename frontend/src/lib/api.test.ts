import { describe, expect, it } from 'vitest'
import { ApiError, fetchMe, login } from './api'
import { loadSession, saveSession } from './session'
import { jsonResponse, mockFetch, userA } from '../test-utils'

describe('login', () => {
  it('envia a senha e devolve token e usuário', async () => {
    const fetch = mockFetch(jsonResponse(200, { token: 'tok', user: userA }))
    await expect(login('segredo')).resolves.toEqual({ token: 'tok', user: userA })
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('http://api.test/auth/login')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(init?.body as string)).toEqual({ password: 'segredo' })
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json')
  })

  it('senha errada vira ApiError 401', async () => {
    mockFetch(jsonResponse(401, { error: 'senha incorreta' }))
    await expect(login('x')).rejects.toMatchObject({ status: 401 })
  })

  it('falha de rede vira ApiError status 0', async () => {
    const fetch = mockFetch()
    fetch.mockRejectedValueOnce(new TypeError('offline'))
    const err = await login('x').catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(0)
  })
})

describe('fetchMe', () => {
  it('manda o Bearer da sessão', async () => {
    saveSession({ token: 'tok', user: userA })
    const fetch = mockFetch(jsonResponse(200, { user: userA }))
    await expect(fetchMe()).resolves.toEqual(userA)
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('http://api.test/me')
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer tok')
  })

  it('401 limpa a sessão', async () => {
    saveSession({ token: 'velho', user: userA })
    mockFetch(jsonResponse(401, { error: 'não autenticado' }))
    await expect(fetchMe()).rejects.toMatchObject({ status: 401 })
    expect(loadSession()).toBeNull()
  })

  it('erro de servidor mantém a sessão', async () => {
    saveSession({ token: 'tok', user: userA })
    mockFetch(jsonResponse(500, { error: 'erro interno' }))
    await expect(fetchMe()).rejects.toMatchObject({ status: 500 })
    expect(loadSession()).not.toBeNull()
  })
})
