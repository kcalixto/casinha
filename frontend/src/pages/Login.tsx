import { useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiError, login } from '../lib/api'
import { saveSession } from '../lib/session'
import { nextOnboardingStep } from '../lib/install'
import { HouseIcon, LockIcon } from '../components/icons'

// Visual: telas/Login.dc.html
export default function Login() {
  const navigate = useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const [password, setPassword] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!password || sending) return
    setSending(true)
    setError('')
    try {
      saveSession(await login(password))
      // primeira vez: guia de instalação → avisos → Hoje
      navigate(nextOnboardingStep(), { replace: true })
    } catch (err) {
      const wrong = err instanceof ApiError && err.status === 401
      setError(wrong ? 'Senha incorreta.' : 'Não deu para entrar agora. Tente de novo.')
      if (wrong) setPassword('')
      setSending(false)
      input.current?.focus()
    }
  }

  return (
    <main className="login">
      <div className="login-brand">
        <div className="login-logo">
          <HouseIcon size={48} />
        </div>
        <h1 className="login-title">Casinha</h1>
        <p className="login-tagline">As tarefas da casa, divididas com carinho.</p>
      </div>

      <form className="login-card" onSubmit={submit} noValidate>
        <label htmlFor="senha" className="login-label">
          Sua senha
        </label>
        <div className={`login-field${error ? ' has-error' : ''}`}>
          <LockIcon />
          <input
            id="senha"
            ref={input}
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'senha-erro' : undefined}
          />
        </div>
        {error && (
          <p id="senha-erro" role="alert" className="login-error">
            {error}
          </p>
        )}
        <button type="submit" className="btn-primary" disabled={sending}>
          {sending ? (
            <>
              <span className="spinner" aria-hidden="true" />
              Entrando…
            </>
          ) : (
            'Entrar'
          )}
        </button>
      </form>

      <p className="login-footnote">
        Cada um tem a sua senha.
        <br />É ela que diz quem está usando.
      </p>
    </main>
  )
}
