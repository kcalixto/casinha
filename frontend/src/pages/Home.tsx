import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AcoesSheet from '../components/AcoesSheet'
import Avatar from '../components/Avatar'
import CategoryMark from '../components/CategoryMark'
import DayBar, { DayBarSkeleton } from '../components/DayBar'
import DayNav from '../components/DayNav'
import DoneBy from '../components/DoneBy'
import FeitaAcoesSheet from '../components/FeitaAcoesSheet'
import FeitaSheet from '../components/FeitaSheet'
import ImprevistaSheet from '../components/ImprevistaSheet'
import { Skeleton, SkeletonRows } from '../components/Skeleton'
import Toast, { type ToastAction } from '../components/Toast'
import { CheckIcon, PlusIcon } from '../components/icons'
import { todaySP } from '../lib/history'
import type { User } from '../lib/session'
import {
  actionsOf,
  adjustDuration,
  anticipatedLabel,
  completeOcc,
  dayNavLabel,
  daySummaryLabel,
  delegateOcc,
  deleteOcc,
  detailLabel,
  fetchDay,
  fetchToday,
  formatMinutes,
  headerDate,
  nextDay,
  overdueLabel,
  panelOf,
  prevDay,
  progressLabel,
  skipOcc,
  undoOcc,
  type Occ,
  type TodayData,
} from '../lib/today'
import { UNPLANNED_DELETE_CONFIRM, unplannedToast, type UnplannedInput } from '../lib/unplanned'
import { useClosable } from '../lib/use-closable'
import { useTone } from '../lib/theme'
import { doerName, initial } from '../lib/user'
import { useUsers } from '../lib/users-context'

type ToastState = { id: number; message: string; detail?: string; actions?: ToastAction[] }
type SheetState =
  | { kind: 'acoes'; occ: Occ }
  | { kind: 'done'; occ: Occ }
  | { kind: 'feita'; occ: Occ }
  | { kind: 'imprevista' }
type Loaded = TodayData & {
  /** de quem é o painel da Feita que pediu esta recarga: só ela comemora o dia completo */
  feita?: string
  /** a ordem do pedido: a resposta velha que chega por último não cobre a nova */
  order: number
}
/** linha em andamento: concluindo (círculo enchendo) ou outra ação (pulso) */
type Working = Record<string, 'completing' | 'busy'>

const occKey = (o: Occ) => `${o.task_id}|${o.due_date}|${o.status}`
const stagger = (i: number) => ({ animationDelay: `${Math.min(i, 8) * 40}ms` })
/** chave de Hoje no cache de dias */
const TODAY = 'hoje'
const load = (day: string | null) => (day ? fetchDay(day) : fetchToday())

// Aba "Hoje" (telas/HomeUserA e HomeUserB): painel de cada pessoa, com as
// atrasadas (uma linha por ocorrência), as de hoje e as feitas hoje. A
// pílula do topo anda pelos dias futuros: lá só aparece o previsto.
export default function Home() {
  const { me, users, byId } = useUsers()
  const tone = useTone()
  const navigate = useNavigate()
  const [viewing, setViewing] = useState(me.id)
  /** dia aberto: null = Hoje; senão, uma data futura */
  const [day, setDay] = useState<string | null>(null)
  /** último resultado de cada dia: voltar a um dia mostra o que já tinha enquanto recarrega */
  const [byDay, setByDay] = useState<Record<string, Loaded>>({})
  /** hoje segundo o back (date do /today) */
  const todayDate = byDay[TODAY]?.date ?? null
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [working, setWorking] = useState<Working>({})
  const [toast, setToast] = useState<ToastState | null>(null)
  const sheet = useClosable<SheetState>()

  /** quantos pedidos de dia já saíram: dá a ordem de cada um */
  const asked = useRef(0)
  const store = useCallback((d: string | null, order: number, result: TodayData, feita?: string) => {
    const key = d ?? TODAY
    setByDay((m) => (m[key]?.order > order ? m : { ...m, [key]: { ...result, feita, order } }))
    setLoadError(false)
  }, [])

  // o dia pode ter mudado desde que a ação começou (ou desde que o aviso apareceu):
  // recarrega o que está aberto agora
  const openDay = useRef(day)
  useEffect(() => {
    openDay.current = day
  }, [day])
  const reload = useCallback(async (feita?: string) => {
    const d = openDay.current
    const order = ++asked.current
    try {
      store(d, order, await load(d), feita)
    } catch {
      setLoadError(true)
    }
  }, [store])

  useEffect(() => {
    let alive = true
    const order = ++asked.current
    load(day)
      .then((d) => alive && store(day, order, d))
      .catch(() => alive && setLoadError(true))
    return () => {
      alive = false
    }
  }, [day, attempt, store])

  // o app fica aberto no fundo por dias: ao voltar, recarrega o dia aberto e,
  // se o dia virou, vai para Hoje
  useEffect(() => {
    const back = () => {
      if (document.visibilityState !== 'visible') return
      if (todaySP() !== todayDate) setDay(null)
      setAttempt((n) => n + 1)
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [todayDate])

  const data = byDay[day ?? TODAY] ?? null
  const owner = byId(viewing) ?? me
  const isMe = viewing === me.id
  const other = (alias: string) => users.find((u) => u.id !== alias)
  const panel = panelOf(data?.occurrences ?? [], viewing)
  const busy = Object.keys(working).length > 0
  const viewDate = day ?? todayDate
  const prev = day && todayDate ? prevDay(day, todayDate) : null
  const next = viewDate && todayDate ? nextDay(viewDate, todayDate) : null
  const dayLabel = viewDate && todayDate ? dayNavLabel(viewDate, todayDate) : 'Hoje'

  function goTo(d: string) {
    setLoadError(false)
    setDay(d === todayDate ? null : d)
  }

  /** abre as ações da linha; enquanto uma chamada dela roda, não: a ocorrência vai mudar */
  function openActions(kind: 'acoes' | 'done', o: Occ) {
    if (!working[occKey(o)]) sheet.open({ kind, occ: o })
  }

  function show(message: string, detail?: string, actions?: ToastAction[]) {
    setToast({ id: Date.now(), message, detail, actions })
  }

  /** roda a chamada marcando a linha, recarrega o dia; devolve se deu certo */
  async function run(o: Occ, mode: 'completing' | 'busy', call: () => Promise<void>): Promise<boolean> {
    const key = occKey(o)
    let ok = false
    setWorking((w) => ({ ...w, [key]: mode }))
    try {
      await call()
      ok = true
    } catch {
      show('Não deu certo. Tente de novo.')
    }
    await reload(ok && mode === 'completing' ? o.assignee : undefined)
    setWorking((w) => {
      const rest = { ...w }
      delete rest[key]
      return rest
    })
    return ok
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
    const done = { ...o, status: 'done' as const, duration: o.expected_duration }
    const counted = `Contou ${formatMinutes(o.expected_duration)}`
    show(`${o.title}: feita por você`, o.unplanned ? counted : `${counted} (a média)`, [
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
    if (await run(o, 'busy', () => undoOcc(o.task_id, o.due_date))) show(`${o.title}: voltou a ficar pendente`)
  }

  /** exclui a imprevista, pendente ou feita */
  async function remove(o: Occ) {
    if (!window.confirm(UNPLANNED_DELETE_CONFIRM)) return
    sheet.close()
    if (await run(o, 'busy', () => deleteOcc(o.task_id, o.due_date, o.status))) show(`${o.title}: excluída`)
  }

  async function unplannedSaved(input: UnplannedInput, today: string) {
    sheet.close()
    await reload()
    show(unplannedToast(input.title, input.date, today))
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
        <DayNav
          label={dayLabel}
          onPrev={prev ? () => goTo(prev) : undefined}
          onNext={next ? () => goTo(next) : undefined}
          onToday={day && todayDate ? () => goTo(todayDate) : undefined}
        />
        {!data && (day ? <Skeleton width="70%" height={15} /> : <DayBarSkeleton />)}
        {data && day && todayDate && <div className="home-summary">{daySummaryLabel(panel, day, todayDate)}</div>}
        {data && !day && <DayBar key={viewing} owner={owner} panel={panel} feita={data.feita === viewing} />}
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
        <div className="panel-fade" key={`${viewing}|${day ?? TODAY}`}>
          {day ? null : panel.overdue.length > 0 ? (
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
                    <button type="button" className="late-text row-open" aria-haspopup="dialog" onClick={() => openActions('acoes', o)}>
                      <span className="name-line">
                        <CategoryMark id={o.category_id} size={20} />
                        <span className="today-name-row">
                          <span className="late-name">{o.title}</span>
                          {o.unplanned && <span className="unplanned-tag">Imprevista</span>}
                        </span>
                      </span>
                      <span className="late-detail">
                        {when} · {formatMinutes(o.expected_duration)}
                      </span>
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

          <section className="today" aria-label={dayLabel}>
            <div className="today-head">
              <h2>{dayLabel}</h2>
              {!day && panel.pending.length + panel.done.length > 0 && <span>{progressLabel(panel)}</span>}
            </div>
            {panel.pending.length + panel.done.length + panel.helped.length === 0 && (
              <p className="today-empty row-enter">{day ? 'Nada previsto.' : 'Nada para hoje.'}</p>
            )}
            {panel.pending.map((o, i) => {
              if (o.ghost) {
                // previsão da "a partir da conclusão": só leitura
                return (
                  <div className="today-row ghost row-enter" key={occKey(o)} style={stagger(i)}>
                    <div className="today-text">
                      <div className="name-line">
                        <CategoryMark id={o.category_id} />
                        <div className="today-name">{o.title}</div>
                      </div>
                      <div className="today-detail">{detailLabel(o, byId)}</div>
                    </div>
                    <span className="ghost-tag">previsão</span>
                  </div>
                )
              }
              const state = working[occKey(o)]
              const canComplete = actionsOf(o).includes('complete')
              return (
                <div
                  className={`today-row row-enter${state === 'busy' ? ' row-working' : ''}${canComplete ? '' : ' no-check'}`}
                  key={occKey(o)}
                  style={stagger(i)}
                >
                  {canComplete && (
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
                  )}
                  <button type="button" className="today-text row-open" aria-haspopup="dialog" onClick={() => openActions('acoes', o)}>
                    <span className="name-line">
                      <CategoryMark id={o.category_id} />
                      <span className="today-name-row">
                        <span className="today-name">{o.title}</span>
                        {o.unplanned && <span className="unplanned-tag">Imprevista</span>}
                      </span>
                    </span>
                    <span className="today-detail">{detailLabel(o, byId)}</span>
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
                  <button type="button" className="today-text row-open" aria-haspopup="dialog" onClick={() => openActions('done', o)}>
                    <span className="name-line">
                      <CategoryMark id={o.category_id} />
                      <span className="today-name-row">
                        <span className="today-name done-name">{o.title}</span>
                        {o.unplanned && <span className="unplanned-tag">Imprevista</span>}
                      </span>
                    </span>
                    {/* no painel do responsável, o avatar de quem fez quando foi outra pessoa (telas/HomeUserB);
                        no de quem fez, de quem era a tarefa */}
                    <DoneBy
                      doer={doer}
                      me={me}
                      minutes={o.duration ?? o.expected_duration}
                      avatar={!helped && !!doer && doer.id !== o.assignee}
                      owner={helped ? byId(o.assignee) : undefined}
                    />
                    {o.due_date > data.date && <span className="done-anticipated">{anticipatedLabel(o.due_date)}</span>}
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
          onDelete={() => remove(current.occ)}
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
          onAdjust={() => sheet.open({ kind: 'feita', occ: current.occ })}
          onUndo={() => undoDone(current.occ)}
          onDelete={current.occ.unplanned ? () => remove(current.occ) : undefined}
          onClose={sheet.close}
        />
      )}
      {current?.kind === 'feita' && (
        <FeitaSheet
          title={current.occ.title}
          average={current.occ.unplanned ? undefined : current.occ.expected_duration}
          initial={current.occ.duration}
          busy={busy}
          closing={sheet.closing}
          onSave={(m) => saveDuration(current.occ, m)}
          onKeep={sheet.close}
        />
      )}
      {current?.kind === 'imprevista' && data && todayDate && (
        <ImprevistaSheet
          assignee={viewing}
          date={data.date}
          today={todayDate}
          closing={sheet.closing}
          onSaved={(input) => unplannedSaved(input, todayDate)}
          onClose={sheet.close}
        />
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
