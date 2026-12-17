// Detecção de sistema e modo de abertura. Fica à parte para push.ts e
// install.ts usarem sem se importarem um ao outro.

export type Platform = 'ios' | 'android'

/** Aberto pelo ícone da tela de início (PWA instalado). */
export function isStandalone(): boolean {
  if (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) return true
  // Safari do iOS antigo só expõe isto
  return (navigator as Navigator & { standalone?: boolean }).standalone === true
}

/** iPadOS se apresenta como Mac: o toque é o que diferencia. Fora isso, Android. */
export function detectPlatform(): Platform {
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod/.test(ua)) return 'ios'
  if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return 'ios'
  return 'android'
}
