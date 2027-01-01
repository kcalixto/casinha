import { useEffect, useRef, type ReactNode } from 'react'

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Folha inferior (telas/Acoes e Feita): fundo escurecido, fecha com Esc e no fundo, foco preso dentro. */
type Props = { label: string; onClose: () => void; children: ReactNode; /** animação de saída (useClosable) */ closing?: boolean }

export default function Sheet({ label, onClose, children, closing }: Props) {
  const ref = useRef<HTMLElement>(null)
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const sheet = ref.current
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        closeRef.current()
        return
      }
      if (e.key !== 'Tab' || !ref.current) return
      const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      // se outra folha abriu enquanto esta descia, o foco já é dela
      const focused = document.activeElement
      if (focused === document.body || sheet?.contains(focused)) previous?.focus?.()
    }
  }, [])

  // ao abrir, e de novo se reabrir enquanto desce
  useEffect(() => {
    if (!closing) ref.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
  }, [closing])

  return (
    <div className={closing ? 'sheet-layer closing' : 'sheet-layer'}>
      <div className="sheet-backdrop" data-testid="sheet-backdrop" aria-hidden="true" onClick={onClose} />
      <section ref={ref} className="sheet" role="dialog" aria-modal="true" aria-label={label}>
        <span className="sheet-handle" aria-hidden="true" />
        {children}
      </section>
    </div>
  )
}
