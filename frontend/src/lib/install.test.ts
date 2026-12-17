import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  canInstall,
  detectPlatform,
  getOnboarding,
  installState,
  isStandalone,
  nextOnboardingStep,
  promptInstall,
  setOnboarding,
  startInstallCapture,
  subscribeInstall,
} from './install'
import { fakePush, setNavigator, setPlatform, setStandalone } from '../test-utils'

describe('detectPlatform', () => {
  it('iPhone é ios', () => {
    setPlatform('iphone')
    expect(detectPlatform()).toBe('ios')
  })

  it('iPad que se apresenta como Mac (com toque) é ios', () => {
    setPlatform('ipad')
    expect(detectPlatform()).toBe('ios')
  })

  it('Mac de verdade (sem toque) não é ios', () => {
    setPlatform('ipad')
    setNavigator('maxTouchPoints', 0)
    expect(detectPlatform()).toBe('android')
  })

  it('Android é android', () => {
    setPlatform('android')
    expect(detectPlatform()).toBe('android')
  })
})

describe('isStandalone', () => {
  it('fora do app instalado é false', () => {
    setStandalone(false)
    expect(isStandalone()).toBe(false)
  })

  it('display-mode standalone é true', () => {
    setStandalone(true)
    expect(isStandalone()).toBe(true)
  })

  it('navigator.standalone (iOS antigo) é true', () => {
    setNavigator('standalone', true)
    expect(isStandalone()).toBe(true)
  })

  it('sem matchMedia não quebra', () => {
    expect(isStandalone()).toBe(false)
  })
})

describe('flags de onboarding', () => {
  it('começam vazias e são guardadas no localStorage', () => {
    expect(getOnboarding()).toEqual({})
    setOnboarding({ installSkipped: true })
    setOnboarding({ pushAsked: true })
    expect(getOnboarding()).toEqual({ installSkipped: true, pushAsked: true })
    expect(JSON.parse(localStorage.getItem('casinha.onboarding')!)).toEqual({ installSkipped: true, pushAsked: true })
    setOnboarding({ pushAsked: false })
    expect(getOnboarding()).toEqual({ installSkipped: true, pushAsked: false })
  })

  it('valor inválido no localStorage vira vazio', () => {
    localStorage.setItem('casinha.onboarding', '{quebrado')
    expect(getOnboarding()).toEqual({})
  })
})

describe('nextOnboardingStep', () => {
  it('fora do app instalado, na primeira vez, vai para o guia', () => {
    setPlatform('android')
    fakePush()
    expect(nextOnboardingStep()).toBe('/instalar')
  })

  it('pulou a instalação e ainda não perguntou dos avisos: vai para os avisos', () => {
    setPlatform('android')
    fakePush()
    setOnboarding({ installSkipped: true })
    expect(nextOnboardingStep()).toBe('/avisos')
  })

  it('instalado e ainda não perguntou: vai para os avisos', () => {
    setPlatform('iphone')
    setStandalone(true)
    fakePush()
    expect(nextOnboardingStep()).toBe('/avisos')
  })

  it('com permissão dada mas sem ter perguntado (saiu e entrou): vai para os avisos', () => {
    setPlatform('android')
    setStandalone(true)
    fakePush({ permission: 'granted' })
    expect(nextOnboardingStep()).toBe('/avisos')
  })

  it('já perguntou: vai para a Hoje', () => {
    setPlatform('android')
    setStandalone(true)
    fakePush()
    setOnboarding({ pushAsked: true })
    expect(nextOnboardingStep()).toBe('/')
  })

  it('permissão negada: vai para a Hoje', () => {
    setPlatform('android')
    setStandalone(true)
    fakePush({ permission: 'denied' })
    expect(nextOnboardingStep()).toBe('/')
  })

  it('iPhone no Safari que pulou a instalação: vai para a Hoje (sem push ali)', () => {
    setPlatform('iphone')
    fakePush()
    setOnboarding({ installSkipped: true })
    expect(nextOnboardingStep()).toBe('/')
  })

  it('navegador sem push: vai para a Hoje', () => {
    setPlatform('android')
    setStandalone(true)
    expect(nextOnboardingStep()).toBe('/')
  })
})

describe('captura do beforeinstallprompt', () => {
  let stop: () => void
  beforeEach(() => {
    stop = startInstallCapture()
  })
  afterEach(() => stop())

  function firePrompt(outcome: 'accepted' | 'dismissed' = 'accepted') {
    const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
      prompt: () => Promise<void>
      userChoice: Promise<{ outcome: string }>
    }
    event.prompt = vi.fn(() => Promise.resolve())
    event.userChoice = Promise.resolve({ outcome })
    window.dispatchEvent(event)
    return event
  }

  it('sem o evento não dá para instalar', async () => {
    expect(canInstall()).toBe(false)
    expect(installState()).toBe('none')
    expect(await promptInstall()).toBe('unavailable')
  })

  it('guarda o evento, segura o mini-banner e avisa quem escuta', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeInstall(listener)
    const event = firePrompt()
    expect(event.defaultPrevented).toBe(true)
    expect(canInstall()).toBe(true)
    expect(installState()).toBe('available')
    expect(listener).toHaveBeenCalled()
    unsubscribe()
  })

  it('promptInstall abre o pedido e devolve a escolha; o evento só vale uma vez', async () => {
    const event = firePrompt('accepted')
    expect(await promptInstall()).toBe('accepted')
    expect(event.prompt).toHaveBeenCalled()
    expect(canInstall()).toBe(false)
  })

  it('appinstalled marca como instalado', () => {
    firePrompt()
    const listener = vi.fn()
    subscribeInstall(listener)
    window.dispatchEvent(new Event('appinstalled'))
    expect(installState()).toBe('installed')
    expect(canInstall()).toBe(false)
    expect(listener).toHaveBeenCalled()
  })
})
