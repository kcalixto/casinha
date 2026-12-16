import { Link, useNavigate } from 'react-router-dom'
import Avatar from '../components/Avatar'
import { ChevronIcon, HistoryIcon, LogoutIcon } from '../components/icons'
import { clearSession } from '../lib/session'
import { useMe } from '../lib/users-context'

// Aba Ajustes (sem mockup: segue os tokens e os componentes das outras telas).
export default function Ajustes() {
  const me = useMe()
  const navigate = useNavigate()

  function logout() {
    clearSession()
    navigate('/login', { replace: true })
  }

  return (
    <main className="page page-enter">
      <header className="page-header">
        <h1 className="title">Ajustes</h1>
      </header>

      <section className="settings-card" style={{ background: me.color_bg }}>
        <Avatar user={me} size={52} />
        <div>
          <div className="settings-name">{me.name}</div>
          <div className="settings-sub">Você entrou com a sua senha.</div>
        </div>
      </section>

      <div className="settings-list">
        <Link to="/ajustes/historico" className="settings-row">
          <span className="settings-row-icon">
            <HistoryIcon />
          </span>
          <span className="settings-row-text">
            <span className="settings-row-title">Histórico de tarefas</span>
            <span className="settings-row-hint">O que foi feito, por quem e quanto tempo levou</span>
          </span>
          <ChevronIcon />
        </Link>
      </div>

      <div className="settings-list">
        <button type="button" className="settings-row settings-logout" onClick={logout}>
          <span className="settings-row-icon">
            <LogoutIcon />
          </span>
          <span className="settings-row-text">
            <span className="settings-row-title">Sair</span>
          </span>
        </button>
      </div>
    </main>
  )
}
