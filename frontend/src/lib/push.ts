import { request } from './api'
import { loadSession } from './session'
import { detectPlatform, isStandalone } from './platform'

/** O que o aparelho permite agora. iOS só tem push no app instalado. */
export type PushSupport = 'unsupported' | 'needs-install' | NotificationPermission

/** Estado da linha "Avisos de tarefa nova" nos Ajustes. */
export type PushStatus = 'on' | 'off' | 'blocked' | 'needs-install' | 'unsupported'

const PATH = '/push/subscriptions'

function hasPushApi(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

export function pushSupport(): PushSupport {
  if (detectPlatform() === 'ios' && !isStandalone()) return 'needs-install'
  if (!hasPushApi()) return 'unsupported'
  return Notification.permission
}

/** Chave VAPID pública (base64url, sem padding) → bytes do applicationServerKey. */
export function urlBase64ToUint8Array(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

function saveSubscription(sub: PushSubscription): Promise<unknown> {
  const { endpoint, keys } = sub.toJSON()
  return request(PATH, { method: 'POST', body: JSON.stringify({ endpoint, keys }) })
}

/**
 * Pede a permissão (chame direto do toque: o iOS e o Chrome recusam pedido
 * fora de um gesto), inscreve o aparelho e grava no back. Devolve a resposta
 * da permissão; só 'granted' chega a inscrever.
 */
export async function enablePush(): Promise<NotificationPermission> {
  // primeira coisa, sem await antes: precisa ficar no mesmo tique do toque
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission
  const key = import.meta.env.VITE_VAPID_PUBLIC_KEY
  if (!key) throw new Error('VITE_VAPID_PUBLIC_KEY vazia')
  const reg = await navigator.serviceWorker.ready
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) }))
  await saveSubscription(sub)
  return 'granted'
}

/**
 * Cancela a inscrição do aparelho e apaga no back. O token é lido na hora da
 * chamada: o Sair chama isto e limpa a sessão em seguida, sem esperar.
 */
export async function disablePush(): Promise<void> {
  const token = loadSession()?.token
  if (!hasPushApi()) return
  const sub = await currentSubscription()
  if (!sub) return
  const { endpoint } = sub
  await sub.unsubscribe()
  await request(PATH, {
    method: 'DELETE',
    body: JSON.stringify({ endpoint }),
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  })
}

/**
 * Ao abrir o app: com permissão dada, regrava a inscrição atual (outro alias
 * no mesmo aparelho, endpoint renovado). Não inscreve quem desativou.
 */
export async function syncPush(): Promise<void> {
  if (pushSupport() !== 'granted') return
  const sub = await currentSubscription()
  if (sub) await saveSubscription(sub)
}

export async function pushStatus(): Promise<PushStatus> {
  const support = pushSupport()
  switch (support) {
    case 'needs-install':
    case 'unsupported':
      return support
    case 'denied':
      return 'blocked'
    case 'default':
      return 'off'
    case 'granted':
      return (await currentSubscription()) ? 'on' : 'off'
  }
}
