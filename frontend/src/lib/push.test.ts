import { describe, expect, it, vi } from 'vitest'
import { disablePush, enablePush, pushStatus, pushSupport, syncPush, urlBase64ToUint8Array } from './push'
import { clearSession, saveSession } from './session'
import { fakePush, fakeSubscription, jsonResponse, mockApi, setPlatform, setStandalone, userA } from '../test-utils'

const okApi = () =>
  mockApi({
    'POST /push/subscriptions': () => new Response(null, { status: 204 }),
    'DELETE /push/subscriptions': () => new Response(null, { status: 204 }),
  })

describe('pushSupport', () => {
  it('sem Notification/PushManager/serviceWorker é unsupported', () => {
    setPlatform('android')
    expect(pushSupport()).toBe('unsupported')
  })

  it('iPhone fora do app instalado é needs-install', () => {
    setPlatform('iphone')
    fakePush()
    expect(pushSupport()).toBe('needs-install')
  })

  it('iPhone no app instalado segue a permissão', () => {
    setPlatform('iphone')
    setStandalone(true)
    fakePush({ permission: 'default' })
    expect(pushSupport()).toBe('default')
  })

  it('Android segue a permissão, mesmo no navegador', () => {
    setPlatform('android')
    fakePush({ permission: 'granted' })
    expect(pushSupport()).toBe('granted')
    fakePush({ permission: 'denied' })
    expect(pushSupport()).toBe('denied')
  })
})

describe('urlBase64ToUint8Array', () => {
  it('converte base64url (sem padding, - e _) em bytes', () => {
    expect([...urlBase64ToUint8Array('AQID')]).toEqual([1, 2, 3])
    expect([...urlBase64ToUint8Array('-_8')]).toEqual([251, 255])
  })
})

describe('enablePush', () => {
  it('pede permissão, inscreve com a chave pública e grava no back', async () => {
    setPlatform('android')
    saveSession({ token: 'tok', user: userA })
    const { notification, pushManager } = fakePush()
    const calls = okApi()
    expect(await enablePush()).toBe('granted')
    expect(notification.requestPermission).toHaveBeenCalled()
    expect(pushManager.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(import.meta.env.VITE_VAPID_PUBLIC_KEY),
    })
    expect(calls).toEqual([
      expect.objectContaining({
        method: 'POST',
        path: '/push/subscriptions',
        body: { endpoint: 'https://push.test/nova', keys: { p256dh: 'p256', auth: 'aut' } },
      }),
    ])
  })

  it('pede a permissão antes de qualquer espera (o toque só vale no mesmo tique)', () => {
    setPlatform('android')
    const { notification } = fakePush()
    okApi()
    void enablePush()
    expect(notification.requestPermission).toHaveBeenCalled()
  })

  it('reaproveita a inscrição que já existe', async () => {
    setPlatform('android')
    const sub = fakeSubscription('https://push.test/velha')
    const { pushManager } = fakePush({ permission: 'granted', subscription: sub })
    const calls = okApi()
    await enablePush()
    expect(pushManager.subscribe).not.toHaveBeenCalled()
    expect(calls[0].body).toEqual(expect.objectContaining({ endpoint: 'https://push.test/velha' }))
  })

  it('negar não inscreve nem chama o back', async () => {
    setPlatform('android')
    const { pushManager } = fakePush({ answer: 'denied' })
    const calls = okApi()
    expect(await enablePush()).toBe('denied')
    expect(pushManager.subscribe).not.toHaveBeenCalled()
    expect(calls).toEqual([])
  })

  it('erro do back sobe', async () => {
    setPlatform('android')
    fakePush()
    mockApi({ 'POST /push/subscriptions': () => jsonResponse(500, { error: 'x' }) })
    await expect(enablePush()).rejects.toThrow()
  })
})

describe('disablePush', () => {
  it('cancela a inscrição e apaga no back', async () => {
    setPlatform('android')
    const sub = fakeSubscription()
    fakePush({ permission: 'granted', subscription: sub })
    const calls = okApi()
    await disablePush()
    expect(sub.unsubscribe).toHaveBeenCalled()
    expect(calls).toEqual([expect.objectContaining({ method: 'DELETE', path: '/push/subscriptions', body: { endpoint: 'https://push.test/abc' } })])
  })

  it('usa o token de quando foi chamado, mesmo que a sessão seja limpa logo depois (Sair)', async () => {
    setPlatform('android')
    saveSession({ token: 'tok', user: userA })
    fakePush({ permission: 'granted', subscription: fakeSubscription() })
    const fetch = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetch)
    const done = disablePush()
    clearSession()
    await done
    const init = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer tok')
  })

  it('sem inscrição não chama o back', async () => {
    setPlatform('android')
    fakePush({ permission: 'granted' })
    const calls = okApi()
    await disablePush()
    expect(calls).toEqual([])
  })

  it('sem suporte não faz nada', async () => {
    setPlatform('android')
    const calls = okApi()
    await disablePush()
    expect(calls).toEqual([])
  })
})

describe('syncPush', () => {
  it('com permissão e inscrição, regrava no back', async () => {
    setPlatform('android')
    fakePush({ permission: 'granted', subscription: fakeSubscription() })
    const calls = okApi()
    await syncPush()
    expect(calls).toEqual([expect.objectContaining({ method: 'POST', path: '/push/subscriptions' })])
  })

  it('com permissão mas sem inscrição (desativou), não inscreve', async () => {
    setPlatform('android')
    const { pushManager } = fakePush({ permission: 'granted' })
    const calls = okApi()
    await syncPush()
    expect(pushManager.subscribe).not.toHaveBeenCalled()
    expect(calls).toEqual([])
  })

  it('sem permissão não faz nada', async () => {
    setPlatform('android')
    const { pushManager } = fakePush({ permission: 'default', subscription: fakeSubscription() })
    const calls = okApi()
    await syncPush()
    expect(pushManager.getSubscription).not.toHaveBeenCalled()
    expect(calls).toEqual([])
  })
})

describe('pushStatus', () => {
  it('traduz o estado para a linha dos Ajustes', async () => {
    setPlatform('android')
    expect(await pushStatus()).toBe('unsupported')
    fakePush({ permission: 'default' })
    expect(await pushStatus()).toBe('off')
    fakePush({ permission: 'granted' })
    expect(await pushStatus()).toBe('off')
    fakePush({ permission: 'granted', subscription: fakeSubscription() })
    expect(await pushStatus()).toBe('on')
    fakePush({ permission: 'denied' })
    expect(await pushStatus()).toBe('blocked')
    setPlatform('iphone')
    expect(await pushStatus()).toBe('needs-install')
  })
})
