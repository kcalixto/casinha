import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { userA } from '../test-utils'
import { DARK_SURFACE, inkOn, mixHex, NEUTRAL, personTone, useDarkMode, useTone } from './theme'

type Listener = (e: { matches: boolean }) => void

/** matchMedia falso só para o tema escuro; devolve como trocar o tema. */
function fakeScheme(dark: boolean) {
  const listeners = new Set<Listener>()
  const mql = {
    matches: dark,
    media: '(prefers-color-scheme: dark)',
    addEventListener: (_: string, l: Listener) => listeners.add(l),
    removeEventListener: (_: string, l: Listener) => listeners.delete(l),
  }
  vi.stubGlobal(
    'matchMedia',
    vi.fn((q: string) => (q === '(prefers-color-scheme: dark)' ? mql : { matches: false, media: q, addEventListener() {}, removeEventListener() {} })),
  )
  return {
    set(on: boolean) {
      mql.matches = on
      listeners.forEach((l) => l({ matches: on }))
    },
    listeners,
  }
}

describe('mixHex', () => {
  it('mistura canal a canal pelo peso da primeira cor', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(mixHex('#ff0000', '#0000ff', 1)).toBe('#ff0000')
    expect(mixHex('#ff0000', '#0000ff', 0)).toBe('#0000ff')
  })

  it('aceita maiúsculas e hex de 3 dígitos', () => {
    expect(mixHex('#FFF', '#000', 1)).toBe('#ffffff')
    expect(mixHex('#F00', '#000000', 0.5)).toBe('#800000')
  })

  it('devolve null para cor inválida', () => {
    expect(mixHex('azul', '#000000', 0.5)).toBeNull()
    expect(mixHex('#12345', '#000000', 0.5)).toBeNull()
  })
})

describe('inkOn', () => {
  it('branco sobre as cores fortes', () => {
    for (const c of ['#4F7CD9', '#8B5CD6', '#D9534F', '#2F9E6E', NEUTRAL]) expect(inkOn(c)).toBe('#ffffff')
  })
  it('quase preto onde o branco não chega a 3:1', () => {
    for (const c of ['#C99A1E', '#7FA632', '#2FA6B8', '#E07B2E']) expect(inkOn(c)).toBe('#17151f')
  })
})

describe('personTone', () => {
  it('no claro usa as cores do banco sem mudar', () => {
    expect(personTone(userA, false)).toEqual({ solid: userA.color, fg: userA.color, bg: userA.color_bg })
  })

  it('no escuro deriva fundo e texto da cor da pessoa', () => {
    expect(personTone(userA, true)).toEqual({
      solid: userA.color,
      fg: mixHex(userA.color, '#ffffff', 0.65),
      bg: mixHex(userA.color, DARK_SURFACE, 0.22),
    })
  })

  it('no escuro, cor inválida cai no neutro', () => {
    const t = personTone({ ...userA, color: 'nada' }, true)
    expect(t.solid).toBe(NEUTRAL)
    expect(t.fg).toBe(mixHex(NEUTRAL, '#ffffff', 0.65))
    expect(t.bg).toBe(mixHex(NEUTRAL, DARK_SURFACE, 0.22))
  })
})

describe('useDarkMode', () => {
  it('segue o tema do sistema e acompanha a troca', () => {
    const scheme = fakeScheme(false)
    const { result, unmount } = renderHook(() => useDarkMode())
    expect(result.current).toBe(false)
    act(() => scheme.set(true))
    expect(result.current).toBe(true)
    unmount()
    expect(scheme.listeners.size).toBe(0)
  })

  it('sem matchMedia fica no claro', () => {
    vi.stubGlobal('matchMedia', undefined)
    const { result } = renderHook(() => useDarkMode())
    expect(result.current).toBe(false)
  })
})

describe('useTone', () => {
  it('aplica o tema atual', () => {
    fakeScheme(true)
    const { result } = renderHook(() => useTone())
    expect(result.current(userA)).toEqual(personTone(userA, true))
  })
})
