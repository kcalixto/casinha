import { isStandalone } from './platform'
import { pushSupport } from './push'

export { detectPlatform, isStandalone, type Platform } from './platform'

// ── Pedido de instalação do Chrome (beforeinstallprompt) ──
// O evento dispara uma vez, cedo, antes de qualquer rota montar: a captura
// começa no main.tsx e o evento fica guardado aqui até o toque em "Instalar app".

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type InstallState = 'none' | 'available' | 'installed'

let deferred: BeforeInstallPromptEvent | null = null
let installed = false
const listeners = new Set<() => void>()

function notify() {
  for (const fn of listeners) fn()
}

/** Liga a captura; devolve a função que desliga (e zera o estado). */
export function startInstallCapture(): () => void {
  function onPrompt(e: Event) {
    e.preventDefault() // segura o mini-banner: quem pede é o botão do guia
    deferred = e as BeforeInstallPromptEvent
    notify()
  }
  function onInstalled() {
    installed = true
    deferred = null
    notify()
  }
  window.addEventListener('beforeinstallprompt', onPrompt)
  window.addEventListener('appinstalled', onInstalled)
  return () => {
    window.removeEventListener('beforeinstallprompt', onPrompt)
    window.removeEventListener('appinstalled', onInstalled)
    deferred = null
    installed = false
    notify()
  }
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function installState(): InstallState {
  return installed ? 'installed' : deferred ? 'available' : 'none'
}

export function canInstall(): boolean {
  return deferred !== null
}

/** Abre o pedido do Chrome. O evento só pode ser usado uma vez. */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const event = deferred
  if (!event) return 'unavailable'
  deferred = null
  notify()
  await event.prompt()
  const { outcome } = await event.userChoice
  return outcome
}

// ── Primeira vez: instalar → ativar avisos → Hoje ──
// No iOS o app instalado tem um localStorage próprio: lá os flags começam vazios.

export type Onboarding = {
  /** tocou em "Fazer isso depois" no guia de instalação */
  installSkipped?: boolean
  /** já respondeu ao pedido de avisos (o Sair zera, porque desinscreve) */
  pushAsked?: boolean
}

const KEY = 'casinha.onboarding'

export function getOnboarding(): Onboarding {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return value && typeof value === 'object' ? (value as Onboarding) : {}
  } catch {
    return {}
  }
}

export function setOnboarding(patch: Onboarding): void {
  localStorage.setItem(KEY, JSON.stringify({ ...getOnboarding(), ...patch }))
}

/** Para onde ir depois do login. */
export function nextOnboardingStep(): '/instalar' | '/avisos' | '/' {
  const flags = getOnboarding()
  if (!isStandalone() && !flags.installSkipped) return '/instalar'
  const support = pushSupport()
  if ((support === 'default' || support === 'granted') && !flags.pushAsked) return '/avisos'
  return '/'
}
