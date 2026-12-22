import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AcoesSheet from '../components/AcoesSheet'
import Avatar from '../components/Avatar'
import CategoryMark from '../components/CategoryMark'
import DoneBy from '../components/DoneBy'
import FeitaAcoesSheet from '../components/FeitaAcoesSheet'
import FeitaSheet from '../components/FeitaSheet'
import ImprevistaSheet from '../components/ImprevistaSheet'
import { Skeleton, SkeletonRows } from '../components/Skeleton'
import Toast, { type ToastAction } from '../components/Toast'
import { CheckIcon, DotsIcon, PlusIcon } from '../components/icons'
import type { User } from '../lib/session'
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
import { UNPLANNED_UNDO_HINT, unplannedToast, type UnplannedInput } from '../lib/unplanned'
import { useClosable } from '../lib/use-closable'
import { useTone } from '../lib/theme'
import { doerName, initial } from '../lib/user'
import { useUsers } from '../lib/users-context'

type ToastState = { id: number; message: string; detail?: string; actions?: ToastAction[] }
type SheetState =
  | { kind: 'acoes'; occ: Occ }
  | { kind: 'done'; occ: Occ }
  | { kind: 'feita'; occ: Occ; current?: number }
  | { kind: 'imprevista' }
/** linha em andamento: concluindo (círculo enchendo) ou outra ação (pulso) */
type Working = Record<string, 'completing' | 'busy'>

const occKey = (o: Occ) => `${o.task_id}|${o.due_date}|${o.status}`
const stagger = (i: number) => ({ animationDelay: `${Math.min(i, 8) * 40}ms` })

// Aba "Hoje" (telas/HomeUserA e HomeUserB): painel de cada pessoa, com as
// atrasadas (uma linha por ocorrência), as de hoje e as feitas hoje.
export default function Home() {
  const { me, users, byId } = useUsers()
  const tone = useTone()
  const navigate = useNavigate()
  const [viewing, setViewing] = useState(me.id)
  const [data, setData] = useState<TodayData | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [working, setWorking] = useState<Working>({})
  const [toast, setToast] = useState<ToastState | null>(null)
  const sheet = useClosable<SheetState>()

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
  const busy = Object.keys(working).length > 0

  function show(message: string, detail?: string, actions?: ToastAction[]) {
    setToast({ id: Date.now(), message, detail, actions })
  }

  /** roda a chamada marcando a linha, recarrega o dia; devolve se deu certo */
  async function run(o: Occ, mode: 'completing' | 'busy', call: () => Promise<void>): Promise<boolean> {
    const key = occKey(o)
    setWorking((w) => ({ ...w, [key]: mode }))
    try {
      await call()
      return true
    } catch {
      show('Não deu certo. Tente de novo.')
      return false
    } finally {
      await reload()
      setWorking((w) => {
        const rest = { ...w }
        delete rest[key]
        return rest
      })
    }
  }

  function undoAction(o: Occ, call = () => undoOcc(o.task_id, o.due_date)): ToastAction {
    return {
      label: 'Desfazer',
      onClick: async () => {
        setToast(null)
        await run(o, 'busy', call)
      },
    }
  }

  async function complete(o: Occ) {
    sheet.close()
    if (!(await run(o, 'completing', () => completeOcc(o.task_id, o.due_date)))) return
    const done = { ...o, status: 'done' as const }
    show(`${o.title}: feita por você`, `Contou ${formatMinutes(o.expected_duration)} (a média)`, [
      { label: 'Ajustar', accent: true, onClick: () => (setToast(null), sheet.open({ kind: 'feita', occ: done })) },
      undoAction(done),
    ])
  }

  async function skip(o: Occ) {
    sheet.close()
    if (!(await run(o, 'busy', () => skipOcc(o.task_id, o.due_date)))) return
    show(`${o.title}: pulada`, undefined, [undoAction(o)])
  }

  async function delegate(o: Occ) {
    sheet.close()
    const to = other(o.assignee)
    if (!(await run(o, 'busy', () => delegateOcc(o.task_id, o.due_date)))) return
    const name = to?.id === me.id ? 'você' : (to?.name ?? 'a outra pessoa')
    // passar de novo devolve
    show(`${o.title}: passou para ${name}`, undefined, [undoAction(o, () => delegateOcc(o.task_id, o.due_date))])
  }

  async function undoDone(o: Occ) {
    sheet.close()
    if (await run(o, 'busy', () => undoOcc(o.task_id, o.due_date))) {
      show(o.unplanned ? `${o.title}: registro apagado` : `${o.title}: voltou a ficar pendente`)
    }
  }

  /** imprevista registrada: recarrega o dia e oferece desfazer (apaga o registro) */
  async function unplannedSaved(created: Occ, input: UnplannedInput) {
    sheet.close()
    await reload()
    const o: Occ = { ...created, title: input.title, due_date: input.date, status: 'done', unplanned: true }
    show(unplannedToast(input.title, input.duration, input.date, data?.date ?? input.date), undefined, [
      {
        label: 'Desfazer',
        onClick: async () => {
          setToast(null)
          if (await run(o, 'busy', () => undoOcc(o.task_id, o.due_date))) show(`${o.title}: registro apagado`)
        },
      },
    ])
  }

  async function saveDuration(o: Occ, minutes: number) {
    sheet.close()
    if (await run(o, 'busy', () => adjustDuration(o.task_id, o.due_date, minutes))) {
      show(`${o.title}: contou ${formatMinutes(minutes)}`)
    }
  }

  const current = sheet.value

  return (
    <main className="home">
      <header className="home-header" style={{ background: tone(owner).bg }}>
        {!isMe && (
          <div className="home-viewing">
            <span>Você está vendo o painel de {owner.name}</span>
            <button type="button" onClick={() => setViewing(me.id)} style={{ color: tone(me).fg }}>
              Voltar ao meu
            </button>
          </div>
        )}
        <div className="home-header-row">
          <div>
            {data ? (
              <div className="home-date" style={{ color: tone(owner).fg }}>
                {headerDate(data.date)}
              </div>
            ) : (
              <Skeleton width={150} height={13} style={{ display: 'block', marginBottom: 6 }} />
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
        {data ? (
          <div className="home-summary">{summaryLabel(panel, isMe, owner.name)}</div>
        ) : (
          <Skeleton width="70%" height={15} />
        )}
      </header>

      {!data && !loadError && (
        <div className="home-loading">
          <SkeletonRows count={4} />
        </div>
      )}
      {loadError && !data && (
        <div className="home-error">
          <p>Não deu para carregar o dia.</p>
          <button type="button" className="link-button" onClick={() => setAttempt((n) => n + 1)}>
            Tentar de novo
          </button>
        </div>
      )}

      {data && (
        <div className="panel-fade" key={viewing}>
          {panel.overdue.length > 0 ? (
            <section className="late" aria-label="Atrasadas">
              <div className="late-head">
                <span className="late-title">Atrasadas</span>
                <span className="late-count">{panel.overdue.length}</span>
              </div>
              {panel.overdue.map((o, i) => {
                const when = overdueLabel(o.due_date, data.date)
                const state = working[occKey(o)]
                return (
                  <div className={`late-row row-enter${state === 'busy' ? ' row-working' : ''}`} key={occKey(o)} style={stagger(i)}>
                    <button
                      type="button"
                      className={`late-check${state === 'completing' ? ' completing' : ''}`}
                      aria-label={`Marcar ${o.title} de ${when} como feita`}
                      disabled={!!state}
                      onClick={() => complete(o)}
                    >
                      <span>{state === 'completing' && <CheckIcon size={16} width={3} />}</span>
                    </button>
                    <Link to={`/tarefas/${o.task_id}`} className="late-text">
                      <div className="name-line">
                        <CategoryMark id={o.category_id} size={20} />
                        <div className="late-name">{o.title}</div>
                      </div>
                      <div className="late-detail">
                        {when} · {formatMinutes(o.expected_duration)}
                      </div>
                    </Link>
                    <button
                      type="button"
                      className="row-more late-more"
                      aria-label={`Mais ações para ${o.title} de ${when}`}
                      onClick={() => sheet.open({ kind: 'acoes', occ: o })}
                    >
                      <DotsIcon />
                    </button>
                  </div>
                )
              })}
            </section>
          ) : (
            <div className="nothing-late row-enter">
              <CheckIcon size={18} />
              Nada atrasado
            </div>
          )}

          <section className="today" aria-label="Hoje">
            <div className="today-head">
              <h2>Hoje</h2>
              {panel.pending.length + panel.done.length > 0 && <span>{progressLabel(panel)}</span>}
            </div>
            {panel.pending.length + panel.done.length + panel.helped.length === 0 && (
              <p className="today-empty row-enter">Nada para hoje.</p>
            )}
            {panel.pending.map((o, i) => {
              const state = working[occKey(o)]
              return (
                <div className={`today-row row-enter${state === 'busy' ? ' row-working' : ''}`} key={occKey(o)} style={stagger(i)}>
                  <button
                    type="button"
                    className={`today-check${state === 'completing' ? ' completing' : ''}`}
                    style={{ borderColor: tone(owner).solid, ...(state === 'completing' ? { background: tone(owner).solid } : {}) }}
                    aria-label={`Marcar ${o.title} como feita`}
                    disabled={!!state}
                    onClick={() => complete(o)}
                  >
                    {state === 'completing' && <CheckIcon />}
                  </button>
                  <Link to={`/tarefas/${o.task_id}`} className="today-text">
                    <div className="name-line">
                      <CategoryMark id={o.category_id} />
                      <div className="today-name">{o.title}</div>
                    </div>
                    <div className="today-detail">{detailLabel(o, byId)}</div>
                  </Link>
                  <button
                    type="button"
                    className="row-more"
                    aria-label={`Mais ações para ${o.title}`}
                    onClick={() => sheet.open({ kind: 'acoes', occ: o })}
                  >
                    <DotsIcon />
                  </button>
                </div>
              )
            })}
            {[...panel.done, ...panel.helped].map((o) => {
              const doer = o.done_by ? byId(o.done_by) : undefined
              // helped: está no painel de quem fez, e a tarefa era da outra pessoa
              const helped = o.assignee !== viewing
              return (
                <div className={`today-row done row-enter${working[occKey(o)] ? ' row-working' : ''}`} key={occKey(o)}>
                  <span className="done-check">
                    <CheckIcon />
                  </span>
                  <div className="today-text">
                    <div className="name-line">
                      <CategoryMark id={o.category_id} />
                      <div className="today-name-row">
                        <div className="today-name done-name">{o.title}</div>
                        {o.unplanned && <span className="unplanned-tag">Imprevista</span>}
                      </div>
                    </div>
                    {/* no painel do responsável, o avatar de quem fez quando foi outra pessoa (telas/HomeUserB);
                        no de quem fez, de quem era a tarefa */}
                    <DoneBy
                      doer={doer}
                      me={me}
                      minutes={o.duration ?? o.expected_duration}
                      avatar={!helped && !!doer && doer.id !== o.assignee}
                      owner={helped ? byId(o.assignee) : undefined}
                    />
                  </div>
                  <button
                    type="button"
                    className="row-more"
                    aria-label={`Mais ações para ${o.title}`}
                    onClick={() => sheet.open({ kind: 'done', occ: o })}
                  >
                    <DotsIcon />
                  </button>
                </div>
              )
            })}
          </section>
        </div>
      )}

      {data && (
        <button type="button" className="fab" onClick={() => sheet.open({ kind: 'imprevista' })}>
          <PlusIcon />
          Imprevista
        </button>
      )}

      {toast && (
        <Toast key={toast.id} message={toast.message} detail={toast.detail} actions={toast.actions} onDismiss={() => setToast(null)} />
      )}

      {current?.kind === 'acoes' && (
        <AcoesSheet
          occ={current.occ}
          me={me}
          byId={byId}
          target={other(current.occ.assignee)}
          busy={busy}
          closing={sheet.closing}
          onDone={() => complete(current.occ)}
          onDelegate={() => delegate(current.occ)}
          onSkip={() => skip(current.occ)}
          onEdit={() => navigate(`/tarefas/${current.occ.task_id}`)}
          onClose={sheet.close}
        />
      )}
      {current?.kind === 'done' && (
        <FeitaAcoesSheet
          title={current.occ.title}
          detail={`Feita por ${doerName(current.occ.done_by ? byId(current.occ.done_by) : undefined, me)} · ${formatMinutes(current.occ.duration ?? current.occ.expected_duration)}`}
          busy={busy}
          closing={sheet.closing}
          undoHint={current.occ.unplanned ? UNPLANNED_UNDO_HINT : undefined}
          onAdjust={() => sheet.open({ kind: 'feita', occ: current.occ, current: current.occ.duration })}
          onUndo={() => undoDone(current.occ)}
          onClose={sheet.close}
        />
      )}
      {current?.kind === 'feita' && (
        <FeitaSheet
          title={current.occ.title}
          average={current.occ.unplanned ? undefined : current.occ.expected_duration}
          initial={current.current}
          busy={busy}
          closing={sheet.closing}
          onSave={(m) => saveDuration(current.occ, m)}
          onKeep={sheet.close}
        />
      )}
      {current?.kind === 'imprevista' && data && (
        <ImprevistaSheet doneBy={viewing} today={data.date} closing={sheet.closing} onSaved={unplannedSaved} onClose={sheet.close} />
      )}
    </main>
  )
}

function PanelAvatar({ user, active, label, onClick }: { user: User; active: boolean; label: string; onClick: () => void }) {
  const tone = useTone()
  if (active) {
    return (
      <span aria-current="page" className="panel-avatar-active">
        <Avatar user={user} />
      </span>
    )
  }
  return (
    <button type="button" className="avatar" aria-label={label} onClick={onClick} style={{ background: tone(user).bg, color: tone(user).fg, border: 0 }}>
      {initial(user.name)}
    </button>
  )
}
