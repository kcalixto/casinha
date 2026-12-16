import { useEffect, useRef, useState } from 'react'
import { CLOSE_MS } from '../lib/use-closable'

export type ToastAction = { label: string; onClick: () => void; accent?: boolean }

type Props = {
  message: string
  detail?: string
  actions?: ToastAction[]
  onDismiss: () => void
  /** ms até sumir sozinho */
  duration?: number
}

/** Aviso escuro no pé da tela (telas/HomeUserB.dc.html), com ações. */
export default function Toast({ message, detail, actions = [], onDismiss, duration = 6000 }: Props) {
  const dismissRef = useRef(onDismiss)
  useEffect(() => {
    dismissRef.current = onDismiss
  })
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    // some com animação: marca a saída e só avisa o pai depois dela
    let out: ReturnType<typeof setTimeout> | undefined
    const id = setTimeout(() => {
      setLeaving(true)
      out = setTimeout(() => dismissRef.current(), CLOSE_MS)
    }, duration)
    return () => {
      clearTimeout(id)
      clearTimeout(out)
    }
  }, [message, detail, duration])

  return (
    <div className={leaving ? 'toast leaving' : 'toast'} role="status">
      <div className="toast-text">
        <div className="toast-message">{message}</div>
        {detail && <div className="toast-detail">{detail}</div>}
      </div>
      {actions.map((a) => (
        <button key={a.label} type="button" className={a.accent ? 'toast-action accent' : 'toast-action'} onClick={a.onClick}>
          {a.label}
        </button>
      ))}
    </div>
  )
}
