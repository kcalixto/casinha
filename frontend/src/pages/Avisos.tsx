import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import StepIndicator from '../components/StepIndicator'
import { BellIcon, HouseIcon } from '../components/icons'
import { setOnboarding } from '../lib/install'
import { enablePush, pushSupport } from '../lib/push'
import { useTone } from '../lib/theme'
import { useUsers } from '../lib/users-context'

/** depois de negar, segue sozinho para a Hoje */
const DENIED_MS = 3000

// Visual: telas/Notificacoes.dc.html (passo 2 de 2).
// O aviso vai só para a outra pessoa: o texto e o exemplo falam dela.
export default function Avisos() {
  const { me, users } = useUsers()
  const tone = useTone()
  const navigate = useNavigate()
  const [support] = useState(pushSupport)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [denied, setDenied] = useState(false)
  const other = users.find((u) => u.id !== me.id)

  const goHome = () => navigate('/', { replace: true })

  useEffect(() => {
    if (!denied) return
    const t = setTimeout(() => navigate('/', { replace: true }), DENIED_MS)
    return () => clearTimeout(t)
  }, [denied, navigate])

  // sem await antes do enablePush: o pedido de permissão precisa nascer do toque
  function activate() {
    if (sending) return
    setSending(true)
    setError('')
    enablePush()
      .then((permission) => {
        if (permission === 'default') {
          // fechou o pedido sem responder: pode tentar de novo
          setSending(false)
          return
        }
        setOnboarding({ pushAsked: true })
        if (permission === 'granted') goHome()
        else setDenied(true)
      })
      .catch(() => {
        setError('Não deu para ativar agora. Tente de novo.')
        setSending(false)
      })
  }

  function notNow() {
    setOnboarding({ pushAsked: true })
    goHome()
  }

  const canAsk = support === 'default' || support === 'granted'

  return (
    <main className="onb onb-avisos page-enter">
      <StepIndicator step={2} color={tone(me).solid} />

      <div className="onb-hero">
        <span className="onb-bell" style={{ color: tone(me).fg, background: tone(me).bg }}>
          <BellIcon size={56} width={1.8} />
        </span>
        <h1 className="onb-title">Quer saber quando surgir tarefa nova?</h1>
        <p className="onb-lead">
          A Casinha avisa sempre que {other?.name ?? 'a outra pessoa'} cadastra uma tarefa. Só isso: sem lembrete de horário.
        </p>
      </div>

      <div className="onb-notif">
        <span className="onb-app-icon onb-notif-icon">
          <HouseIcon heart={false} />
        </span>
        <div className="onb-notif-text">
          <div className="onb-notif-head">
            <span>Casinha</span>
            <span className="onb-notif-when">agora</span>
          </div>
          <div className="onb-notif-body">{other?.name ?? 'Alguém'} cadastrou: Limpar a geladeira</div>
        </div>
      </div>
      <div className="onb-notif-caption">Exemplo de aviso</div>

      <div className="onb-spacer" />
      <div className="onb-actions">
        {denied ? (
          <>
            <p role="alert" className="onb-note">
              Tudo bem, sem avisos. Dá para liberar depois nos ajustes do celular.
            </p>
            <button type="button" className="btn-primary" onClick={goHome}>
              Continuar
            </button>
          </>
        ) : canAsk ? (
          <>
            {error && (
              <p role="alert" className="onb-error">
                {error}
              </p>
            )}
            <button type="button" className="btn-primary" disabled={sending} onClick={activate}>
              {sending ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  Ativando…
                </>
              ) : (
                'Ativar avisos'
              )}
            </button>
            <button type="button" className="onb-later" onClick={notNow}>
              Agora não
            </button>
            {support === 'default' && (
              <p className="onb-footnote">O celular vai pedir sua permissão em seguida. Dá para mudar depois nos ajustes.</p>
            )}
          </>
        ) : (
          <>
            <p className="onb-note">
              {support === 'needs-install'
                ? 'Abra a Casinha pelo ícone na tela de início e entre de novo para ativar os avisos.'
                : support === 'denied'
                  ? 'Os avisos estão bloqueados. Dá para liberar nos ajustes do celular.'
                  : 'Este navegador não recebe avisos.'}
            </p>
            <button type="button" className="btn-primary" onClick={goHome}>
              Entendi
            </button>
          </>
        )}
      </div>
    </main>
  )
}
