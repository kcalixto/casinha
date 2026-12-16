import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AcoesSheet from '../components/AcoesSheet'
import Avatar from '../components/Avatar'
import FeitaSheet from '../components/FeitaSheet'
import Toast, { type ToastAction } from '../components/Toast'
import { CheckIcon, DotsIcon } from '../components/icons'
import { clearSession, type User } from '../lib/session'
import {
  adjustDuration,
  completeOcc,
  delegateOcc,
  detailLabel,
  fetchToday,
  formatMinutes,
  headerDate,
  overdueLabel,
  panelOf,
  progressLabel,
  skipOcc,
  summaryLabel,
  undoOcc,
  type Occ,
  type TodayData,
} from '../lib/today'
import { initial } from '../lib/user'
import { useUsers } from '../lib/users-context'

type ToastState = { id: number; message: string; detail?: string; actions?: ToastAction[] }
type SheetState = { kind: 'acoes'; occ: Occ } | { kind: 'feita'; occ: Occ } | null

const occKey = (o: Occ) => `${o.task_id}|${o.due_date}|${o.status}`

// Aba "Hoje" (telas/HomeUserA e HomeUserB): painel de cada pessoa, com as
// atrasadas (uma linha por ocorrência), as de hoje e as feitas hoje.
export default function Home() {
  const { me, users, byId } = useUsers()
  const navigate = useNavigate()
  const [viewing, setViewing] = useState(me.id)
  const [data, setData] = useState<TodayData | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<ToastState | null>(null)
  const [sheet, setSheet] = useState<SheetState>(null)

  const reload = useCallback(async () => {
    try {
      setData(await fetchToday())
      setLoadError(false)
    } catch {
      setLoadError(true)
    }
  }, [])

  useEffect(() => {
    let alive = true
    fetchToday()
      .then((d) => alive && (setData(d), setLoadError(false)))
      .catch(() => alive && setLoadError(true))
    return () => {
      alive = false
    }
  }, [attempt])

  const owner = byId(viewing) ?? me
  const isMe = viewing === me.id
  const other = (alias: string) => users.find((u) => u.id !== alias)
  const panel = panelOf(data?.occurrences ?? [], viewing)

  function show(message: string, detail?: string, actions?: ToastAction[]) {
    setToast({ id: Date.now(), message, detail, actions })
  }

  /** roda a chamada, recarrega o dia; devolve se deu certo */
  async function run(call: () => Promise<void>): Promise<boolean> {
    setBusy(true)
    try {
      await call()
      return true
    } catch {
      show('Não deu certo. Tente de novo.')
      return false
    } finally {
      setBusy(false)
      await reload()
    }
  }

  function undoAction(o: Occ, call = () => undoOcc(o.task_id, o.due_date)): ToastAction {
    return {
      label: 'Desfazer',
      onClick: async () => {
        setToast(null)
        await run(call)
      },
    }
  }

  async function complete(o: Occ) {
    setSheet(null)
    if (!(await run(() => completeOcc(o.task_id, o.due_date)))) return
    show(`${o.title}: feita por você`, `Contou ${formatMinutes(o.expected_duration)} (a média)`, [
      { label: 'Ajustar', accent: true, onClick: () => (setToast(null), setSheet({ kind: 'feita', occ: o })) },
      undoAction(o),
    ])
  }

  async function skip(o: Occ) {
    setSheet(null)
    if (!(await run(() => skipOcc(o.task_id, o.due_date)))) return
    show(`${o.title}: pulada`, undefined, [undoAction(o)])
  }

  async function delegate(o: Occ) {
    setSheet(null)
    const to = other(o.assignee)
    if (!(await run(() => delegateOcc(o.task_id, o.due_date)))) return
    const name = to?.id === me.id ? 'você' : (to?.name ?? 'a outra pessoa')
    // passar de novo devolve
    show(`${o.title}: passou para ${name}`, undefined, [undoAction(o, () => delegateOcc(o.task_id, o.due_date))])
  }

  async function saveDuration(o: Occ, minutes: number) {
    setSheet(null)
    if (await run(() => adjustDuration(o.task_id, o.due_date, minutes))) {
      show(`${o.title}: contou ${formatMinutes(minutes)}`)
    }
  }

  function logout() {
    clearSession()
    navigate('/login', { replace: true })
  }

  return (
    <main className="home">
      <header className="home-header" style={{ background: owner.color_bg }}>
        {!isMe && (
          <div className="home-viewing">
            <span>Você está vendo o painel de {owner.name}</span>
            <button type="button" onClick={() => setViewing(me.id)} style={{ color: me.color }}>
              Voltar ao meu
            </button>
          </div>
        )}
        <div className="home-header-row">
          <div>
            {data && (
              <div className="home-date" style={{ color: owner.color }}>
                {headerDate(data.date)}
              </div>
            )}
            <h1 className="title">{isMe ? `Oi, ${me.name}` : owner.name}</h1>
          </div>
          <nav className="panel-switch" aria-label="Trocar de painel">
            {users.map((u) => (
              <PanelAvatar
                key={u.id}
                user={u}
                active={u.id === viewing}
                label={u.id === me.id ? 'Ver meu painel' : `Ver painel de ${u.name}`}
                onClick={() => setViewing(u.id)}
              />
            ))}
          </nav>
        </div>
        {data && <div className="home-summary">{summaryLabel(panel, isMe, owner.name)}</div>}
      </header>

      {loadError && !data && (
        <div className="home-error">
          <p>Não deu para carregar o dia.</p>
          <button type="button" className="link-button" onClick={() => setAttempt((n) => n + 1)}>
            Tentar de novo
          </button>
        </div>
      )}

      {data && (
        <>
          {panel.overdue.length > 0 ? (
            <section className="late" aria-label="Atrasadas">
              <div className="late-head">
                <span className="late-title">Atrasadas</span>
                <span className="late-count">{panel.overdue.length}</span>
              </div>
              {panel.overdue.map((o) => {
                const when = overdueLabel(o.due_date, data.date)
                return (
                  <div className="late-row" key={occKey(o)}>
                    <button
                      type="button"
                      className="late-check"
                      aria-label={`Marcar ${o.title} de ${when} como feita`}
                      disabled={busy}
                      onClick={() => complete(o)}
                    >
                      <span />
                    </button>
                    <Link to={`/tarefas/${o.task_id}`} className="late-text">
                      <div className="late-name">{o.title}</div>
                      <div className="late-detail">
                        {when} · {formatMinutes(o.expected_duration)}
                      </div>
                    </Link>
                    <button
                      type="button"
                      className="row-more late-more"
                      aria-label={`Mais ações para ${o.title} de ${when}`}
                      onClick={() => setSheet({ kind: 'acoes', occ: o })}
                    >
                      <DotsIcon />
                    </button>
                  </div>
                )
              })}
            </section>
          ) : (
            <div className="nothing-late">
              <CheckIcon size={18} />
              Nada atrasado
            </div>
          )}

          <section className="today" aria-label="Hoje">
            <div className="today-head">
              <h2>Hoje</h2>
              {panel.pending.length + panel.done.length > 0 && <span>{progressLabel(panel)}</span>}
            </div>
            {panel.pending.length + panel.done.length === 0 && <p className="today-empty">Nada para hoje.</p>}
            {panel.pending.map((o) => (
              <div className="today-row" key={occKey(o)}>
                <button
                  type="button"
                  className="today-check"
                  style={{ borderColor: owner.color }}
                  aria-label={`Marcar ${o.title} como feita`}
                  disabled={busy}
                  onClick={() => complete(o)}
                />
                <Link to={`/tarefas/${o.task_id}`} className="today-text">
                  <div className="today-name">{o.title}</div>
                  <div className="today-detail">{detailLabel(o, byId)}</div>
                </Link>
                <button
                  type="button"
                  className="row-more"
                  aria-label={`Mais ações para ${o.title}`}
                  onClick={() => setSheet({ kind: 'acoes', occ: o })}
                >
                  <DotsIcon />
                </button>
              </div>
            ))}
            {panel.done.map((o) => (
              <DoneRow key={occKey(o)} occ={o} doer={o.done_by ? byId(o.done_by) : undefined} me={me} />
            ))}
          </section>
        </>
      )}

      <button type="button" className="link-button home-logout" onClick={logout}>
        Sair
      </button>

      {toast && (
        <Toast key={toast.id} message={toast.message} detail={toast.detail} actions={toast.actions} onDismiss={() => setToast(null)} />
      )}

      {sheet?.kind === 'acoes' && (
        <AcoesSheet
          occ={sheet.occ}
          me={me}
          byId={byId}
          target={other(sheet.occ.assignee)}
          busy={busy}
          onDone={() => complete(sheet.occ)}
          onDelegate={() => delegate(sheet.occ)}
          onSkip={() => skip(sheet.occ)}
          onEdit={() => navigate(`/tarefas/${sheet.occ.task_id}`)}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === 'feita' && (
        <FeitaSheet
          title={sheet.occ.title}
          average={sheet.occ.expected_duration}
          busy={busy}
          onSave={(m) => saveDuration(sheet.occ, m)}
          onKeep={() => setSheet(null)}
        />
      )}
    </main>
  )
}

function PanelAvatar({ user, active, label, onClick }: { user: User; active: boolean; label: string; onClick: () => void }) {
  if (active) {
    return (
      <span aria-current="page">
        <Avatar user={user} />
      </span>
    )
  }
  return (
    <button type="button" className="avatar" aria-label={label} onClick={onClick} style={{ background: user.color_bg, color: user.color, border: 0 }}>
      {initial(user.name)}
    </button>
  )
}

function DoneRow({ occ, doer, me }: { occ: Occ; doer?: User; me: User }) {
  return (
    <div className="today-row done">
      <span className="done-check">
        <CheckIcon />
      </span>
      <div className="today-text">
        <div className="today-name done-name">{occ.title}</div>
        <div className="done-detail">
          Feita por{' '}
          {/* avatar só quando quem fez não é o dono da linha (telas/HomeUserB) */}
          {doer && doer.id !== occ.assignee && (
            <span className="done-avatar" style={{ background: doer.color }} aria-hidden="true">
              {initial(doer.name)}
            </span>
          )}{' '}
          {doer?.id === me.id ? 'você' : (doer?.name ?? 'alguém')} · {formatMinutes(occ.duration ?? occ.expected_duration)}
        </div>
      </div>
    </div>
  )
}
