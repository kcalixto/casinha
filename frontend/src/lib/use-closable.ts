import { useCallback, useEffect, useRef, useState } from 'react'
import { reducedMotion } from './motion'

/** Duração da animação de saída das folhas (casa com o CSS). */
export const CLOSE_MS = 200

/**
 * Estado de algo que abre e fecha com animação (folhas). `close()` marca
 * `closing` e só limpa o valor depois da animação de saída.
 */
export function useClosable<T>() {
  const [state, setState] = useState<{ value: T | null; closing: boolean }>({ value: null, closing: false })
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const open = useCallback((value: T) => {
    clearTimeout(timer.current)
    setState({ value, closing: false })
  }, [])

  const close = useCallback(() => {
    clearTimeout(timer.current)
    setState((s) => (s.value === null ? s : { ...s, closing: true }))
    timer.current = setTimeout(() => setState({ value: null, closing: false }), reducedMotion() ? 0 : CLOSE_MS)
  }, [])

  useEffect(() => () => clearTimeout(timer.current), [])

  return { value: state.value, closing: state.closing, open, close }
}
