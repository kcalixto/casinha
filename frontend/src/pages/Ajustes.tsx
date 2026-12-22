import { Tags } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Avatar from '../components/Avatar'
import { Skeleton } from '../components/Skeleton'
import { BellIcon, ChevronIcon, DownloadIcon, HistoryIcon, LogoutIcon } from '../components/icons'
import { clearSession } from '../lib/session'
import { useMe } from '../lib/users-context'
import { isStandalone, setOnboarding } from '../lib/install'
import { disablePush, pushStatus, type PushStatus } from '../lib/push'
import { useTone } from '../lib/theme'

const STATUS_LABEL: Record<PushStatus, string> = {
  on: 'Ativados',
  off: 'Desativados',
  blocked: 'Bloqueados no celular',
  'needs-install': 'Instale o app para receber',
  unsupported: 'Este navegador não recebe avisos',
}

function RowContent({ icon, title, hint, chevron = true }: { icon: ReactNode; title: string; hint: ReactNode; chevron?: boolean }) {
  return (
    <>
      <span className="settings-row-icon">{icon}</span>
      <span className="settings-row-text">
        <span className="settings-row-title">{title}</span>
        <span className="settings-row-hint">{hint}</span>
      </span>
      {chevron && <ChevronIcon />}
    </>
  )
}

/** "Avisos de tarefa nova": o estado do aparelho e o que o toque faz. */
function PushRow() {
  const [status, setStatus] = useState<PushStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [explain, setExplain] = useState(false)

  useEffect(() => {
    let alive = true
    pushStatus()
      .then((s) => alive && setStatus(s))
      .catch(() => alive && setStatus('unsupported'))
    return () => {
      alive = false
    }
  }, [])

  function turnOff() {
    setBusy(true)
    disablePush()
      .catch(() => {}) // a inscrição local já caiu; o back limpa no próximo envio
      .then(pushStatus)
      .then((s) => setStatus(s ?? 'off'))
      .finally(() => setBusy(false))
  }

  const title = 'Avisos de tarefa nova'
  const icon = <BellIcon />
  if (!status)
    return (
      <div className="settings-row" role="status" aria-label="Carregando">
        <RowContent icon={icon} title={title} hint={<Skeleton width="45%" height={11} />} chevron={false} />
      </div>
    )
  const hint = STATUS_LABEL[status]
  switch (status) {
    case 'on':
      return (
        <button type="button" className={`settings-row settings-button${busy ? ' is-busy' : ''}`} disabled={busy} onClick={turnOff}>
          <RowContent icon={icon} title={title} hint={hint} chevron={false} />
          <span className="settings-switch is-on" aria-hidden="true" />
        </button>
      )
    case 'off':
      return (
        <Link to="/avisos" className="settings-row">
          <RowContent icon={icon} title={title} hint={hint} chevron={false} />
          <span className="settings-switch" aria-hidden="true" />
        </Link>
      )
    case 'needs-install':
      return (
        <Link to="/instalar" className="settings-row">
          <RowContent icon={icon} title={title} hint={hint} />
        </Link>
      )
    case 'blocked':
      return (
        <>
          <button type="button" className="settings-row settings-button" aria-expanded={explain} onClick={() => setExplain((v) => !v)}>
            <RowContent icon={icon} title={title} hint={hint} chevron={false} />
          </button>
          {explain && (
            <p className="settings-explain">
              Você recusou os avisos neste celular. Para receber, libere os avisos da Casinha nos ajustes do celular e volte aqui.
            </p>
          )}
        </>
      )
    case 'unsupported':
      return (
        <div className="settings-row">
          <RowContent icon={icon} title={title} hint={hint} chevron={false} />
        </div>
      )
  }
}

// Aba Ajustes (sem mockup: segue os tokens e os componentes das outras telas).
export default function Ajustes() {
  const me = useMe()
  const tone = useTone()
  const navigate = useNavigate()

  function logout() {
    // sem esperar: o disablePush já leu o token; o aparelho para de receber em nome de quem saiu
    disablePush().catch(() => {})
    setOnboarding({ pushAsked: false })
    clearSession()
    navigate('/login', { replace: true })
  }

  return (
    <main className="page page-enter">
      <header className="page-header">
        <h1 className="title">Ajustes</h1>
      </header>

      <section className="settings-card" style={{ background: tone(me).bg }}>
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
        <PushRow />
        <Link to="/ajustes/categorias" className="settings-row">
          <RowContent icon={<Tags size={22} strokeWidth={2} aria-hidden="true" />} title="Categorias" hint="Ícone e cor para agrupar as tarefas" />
        </Link>
        {!isStandalone() && (
          <Link to="/instalar" className="settings-row">
            <RowContent icon={<DownloadIcon size={22} />} title="Instalar o app" hint="Abre direto da tela de início, como um app" />
          </Link>
        )}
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
