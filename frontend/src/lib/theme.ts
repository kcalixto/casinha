// Tema escuro: segue o sistema (prefers-color-scheme), sem opção nos Ajustes.
// Os tokens mudam no CSS; as cores de pessoa vêm do banco e são derivadas aqui.
import { useCallback, useSyncExternalStore } from 'react'
import type { User } from './session'

/** Superfície do tema escuro (casa com --surface no styles.css). */
export const DARK_SURFACE = '#221f2d'
/** Cor de pessoa quando a do banco é inválida; em Horas, a do "Sem categoria". */
export const NEUTRAL = '#8a86a0'

const QUERY = '(prefers-color-scheme: dark)'

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
}

/** Mistura `a` sobre `b`, com peso `weight` (0–1) para `a`. null se alguma for inválida. */
export function mixHex(a: string, b: string, weight: number): string | null {
  const ca = parseHex(a)
  const cb = parseHex(b)
  if (!ca || !cb) return null
  return `#${ca.map((v, i) => Math.round(v * weight + cb[i] * (1 - weight)).toString(16).padStart(2, '0')).join('')}`
}

/** Luminância relativa da cor (WCAG). */
function luminance(hex: string): number {
  const [r, g, b] = (parseHex(hex) ?? [0, 0, 0]).map((v) => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Cor de um ícone sobre `hex`: branco ou, se ele não chega a 3:1, quase preto. */
export function inkOn(hex: string): string {
  return 1.05 / (luminance(hex) + 0.05) >= 3 ? '#ffffff' : '#17151f'
}

/** solid: preenchimento e borda; fg: texto; bg: fundo tingido. */
export type Tone = { solid: string; fg: string; bg: string }

/** No claro, as cores do banco; no escuro, fundo e texto derivados de `color`. */
export function personTone(user: Pick<User, 'color' | 'color_bg'>, dark: boolean): Tone {
  if (!dark) return { solid: user.color, fg: user.color, bg: user.color_bg }
  const solid = parseHex(user.color) ? user.color : NEUTRAL
  return { solid, fg: mixHex(solid, '#ffffff', 0.65)!, bg: mixHex(solid, DARK_SURFACE, 0.22)! }
}

function media(): MediaQueryList | null {
  return typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null
}

function subscribe(cb: () => void): () => void {
  const mql = media()
  if (!mql) return () => {}
  mql.addEventListener('change', cb)
  return () => mql.removeEventListener('change', cb)
}

const snapshot = () => media()?.matches ?? false

/** true quando o sistema está no tema escuro; acompanha a troca. */
export function useDarkMode(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false)
}

/** Cores da pessoa no tema atual. */
export function useTone(): (user: Pick<User, 'color' | 'color_bg'>) => Tone {
  const dark = useDarkMode()
  return useCallback((user) => personTone(user, dark), [dark])
}
