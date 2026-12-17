import { describe, expect, it, vi } from 'vitest'
import source from '../public/sw.js?raw'

type Listener = (event: unknown) => void

/** Carrega public/sw.js com um `self` simulado e devolve os handlers registrados. */
function loadSW(windows: Array<{ url: string; focus: () => Promise<unknown>; navigate?: (url: string) => Promise<unknown> }> = []) {
  const listeners: Record<string, Listener> = {}
  const self = {
    location: { origin: 'https://casinha.test' },
    addEventListener: (type: string, fn: Listener) => (listeners[type] = fn),
    skipWaiting: vi.fn(() => Promise.resolve()),
    registration: { showNotification: vi.fn(() => Promise.resolve()) },
    clients: {
      claim: vi.fn(() => Promise.resolve()),
      matchAll: vi.fn(() => Promise.resolve(windows)),
      openWindow: vi.fn(() => Promise.resolve(null)),
    },
  }
  new Function('self', source)(self)
  return { listeners, self }
}

/** Dispara um evento e espera o que foi passado ao waitUntil. */
async function dispatch(listener: Listener, event: Record<string, unknown>) {
  let pending: Promise<unknown> = Promise.resolve()
  listener({ ...event, waitUntil: (p: Promise<unknown>) => (pending = p) })
  await pending
}

describe('service worker', () => {
  it('não intercepta fetch (sem cache offline)', () => {
    const { listeners } = loadSW()
    expect(listeners.fetch).toBeUndefined()
  })

  it('push mostra o aviso com título, corpo, ícone e a url', async () => {
    const { listeners, self } = loadSW()
    const payload = { title: 'Casinha', body: 'Bruno cadastrou: Limpar a geladeira', url: '/tarefas' }
    await dispatch(listeners.push, { data: { json: () => payload } })
    expect(self.registration.showNotification).toHaveBeenCalledWith('Casinha', {
      body: 'Bruno cadastrou: Limpar a geladeira',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: '/tarefas' },
    })
  })

  it('push sem payload legível ainda mostra um aviso', async () => {
    const { listeners, self } = loadSW()
    await dispatch(listeners.push, {
      data: {
        json: () => {
          throw new SyntaxError('x')
        },
      },
    })
    expect(self.registration.showNotification).toHaveBeenCalledWith('Casinha', expect.objectContaining({ data: { url: '/' } }))
  })

  it('tocar no aviso fecha, foca a janela aberta e navega para a url', async () => {
    const win = { url: 'https://casinha.test/', focus: vi.fn(() => Promise.resolve()), navigate: vi.fn(() => Promise.resolve()) }
    const { listeners, self } = loadSW([win])
    const close = vi.fn()
    await dispatch(listeners.notificationclick, { notification: { close, data: { url: '/tarefas' } } })
    expect(close).toHaveBeenCalled()
    expect(win.focus).toHaveBeenCalled()
    expect(win.navigate).toHaveBeenCalledWith('/tarefas')
    expect(self.clients.openWindow).not.toHaveBeenCalled()
  })

  it('tocar no aviso sem janela aberta abre uma nova na url', async () => {
    const { listeners, self } = loadSW()
    await dispatch(listeners.notificationclick, { notification: { close: vi.fn(), data: { url: '/tarefas' } } })
    expect(self.clients.openWindow).toHaveBeenCalledWith('/tarefas')
  })

  it('se a janela não deixa navegar, abre uma nova', async () => {
    const win = {
      url: 'https://casinha.test/',
      focus: vi.fn(() => Promise.resolve()),
      navigate: vi.fn(() => Promise.reject(new TypeError('não controlada'))),
    }
    const { listeners, self } = loadSW([win])
    await dispatch(listeners.notificationclick, { notification: { close: vi.fn(), data: { url: '/tarefas' } } })
    expect(self.clients.openWindow).toHaveBeenCalledWith('/tarefas')
  })
})
