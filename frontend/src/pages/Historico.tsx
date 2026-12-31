import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import CategoryFilter from '../components/CategoryFilter'
import CategoryMark from '../components/CategoryMark'
import DoneBy from '../components/DoneBy'
import FeitaAcoesSheet from '../components/FeitaAcoesSheet'
import FeitaSheet from '../components/FeitaSheet'
import { SkeletonRows } from '../components/Skeleton'
import Toast from '../components/Toast'
import { BackIcon, CheckIcon } from '../components/icons'
import { UNPLANNED_FILTER, dayLabel, fetchHistory, groupByDay, todaySP, type HistoryItem, type HistoryPage } from '../lib/history'
import { adjustDuration, anticipatedLabel, deleteOcc, formatMinutes, undoOcc } from '../lib/today'
import { UNPLANNED_DELETE_CONFIRM } from '../lib/unplanned'
import { useClosable } from '../lib/use-closable'
import { doerName } from '../lib/user'
import { useUsers } from '../lib/users-context'

type SheetState = { kind: 'acoes' | 'feita'; item: HistoryItem }

// Ajustes › Histórico: as feitas, por dia, com quem fez e o tempo.
export default function Historico() {
  const { me, users, byId } = useUsers()
  const [by, setBy] = useState('')
  const [categories, setCategories] = useState<string[]>([])
  const [list, setList] = useState<HistoryPage | null>(null)
  const [error, setError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  /** a lista que está buscando mais: a de um filtro já trocado não prende a nova */
  const [extending, setExtending] = useState<HistoryPage | null>(null)
  const loadingMore = list !== null && extending === list
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null)
  const sheet = useClosable<SheetState>()
  const sentinel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    fetchHistory({ by, categories })
      .then((p) => {
        if (!alive) return
        setList(p)
        setError(false)
      })
      .catch(() => alive && setError(true))
    return () => {
      alive = false
    }
  }, [by, categories, reloadKey])

  async function loadMore() {
    if (!list?.next_cursor || loadingMore) return
    setExtending(list)
    try {
      const p = await fetchHistory({ by, categories }, list.next_cursor)
      // o filtro mudou ou a lista recarregou nesse meio-tempo: esta página era da outra
      setList((cur) => (cur === list ? { items: [...list.items, ...p.items], next_cursor: p.next_cursor } : cur))
    } catch {
      if (latest.current.list === list) setToast({ id: Date.now(), message: 'Não deu para carregar mais.' })
    } finally {
      setExtending((cur) => (cur === list ? null : cur))
    }
  }

  const latest = useRef({ list, loadMore })
  useEffect(() => {
    latest.current = { list, loadMore }
  })

  // carrega mais ao chegar no fim da lista. Observa de novo a cada lista: a
  // recarregada pode vir com o mesmo cursor, e o fim dela já estar à vista
  useEffect(() => {
    const el = sentinel.current
    if (!el || !list?.next_cursor || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && latest.current.loadMore())
    io.observe(el)
    return () => io.disconnect()
  }, [list])

  /** some a lista, com o cursor e o erro dela, até chegar a do filtro novo */
  function clear() {
    setList(null)
    setError(false)
  }

  function pick(alias: string) {
    if (alias === by) return
    clear()
    setBy(alias)
  }

  function pickCategories(ids: string[]) {
    if (ids.join() === categories.join()) return
    clear()
    setCategories(ids)
  }

  async function act(call: () => Promise<void>, message: string) {
    setBusy(true)
    sheet.close()
    try {
      await call()
      setToast({ id: Date.now(), message })
      setReloadKey((k) => k + 1)
    } catch {
      setToast({ id: Date.now(), message: 'Não deu certo. Tente de novo.' })
    } finally {
      setBusy(false)
    }
  }

  /** exclui a imprevista */
  function remove(it: HistoryItem) {
    if (window.confirm(UNPLANNED_DELETE_CONFIRM)) act(() => deleteOcc(it.task_id, it.due_date, 'done'), `${it.title}: excluída`)
  }

  const today = todaySP()
  const current = sheet.value

  return (
    <main className="page page-enter">
      <header className="form-header">
        <Link to="/ajustes" aria-label="Voltar" className="icon-button">
          <BackIcon />
        </Link>
        <h1 className="form-title">Histórico</h1>
      </header>

      <div className="history-filter segmented" role="group" aria-label="Filtrar">
        {[{ id: '', name: 'Todos' }, ...users, { id: UNPLANNED_FILTER, name: 'Imprevistas' }].map((u) => (
          <button key={u.id || 'all'} type="button" className="segment" aria-pressed={by === u.id} onClick={() => pick(u.id)}>
            {u.name}
          </button>
        ))}
      </div>
      <div className="filter-chips">
        <CategoryFilter value={categories} onChange={pickCategories} />
      </div>

      {list === null && !error && <SkeletonRows count={5} />}
      {list === null && error && (
        <div className="page-note">
          <p>Não deu para carregar o histórico.</p>
          <button type="button" className="link-button" onClick={() => setReloadKey((k) => k + 1)}>
            Tentar de novo
          </button>
        </div>
      )}
      {list?.items.length === 0 && (
        <p className="page-note" role="status">
          {by || categories.length ? 'Nada feito com esse filtro.' : 'Nada feito ainda.'}
        </p>
      )}

      {list &&
        groupByDay(list.items).map((g) => {
          const label = dayLabel(g.date, today)
          return (
            <section key={g.date} className="history-day" aria-label={label}>
              <h2 className="history-day-title">{label}</h2>
              {g.items.map((it, i) => {
                const text = (
                  <>
                    <span className="name-line">
                      <CategoryMark id={it.category_id} />
                      <span className="today-name-row">
                        <span className="today-name">{it.title}</span>
                        {it.unplanned && <span className="unplanned-tag">Imprevista</span>}
                      </span>
                    </span>
                    <DoneBy doer={byId(it.done_by)} me={me} minutes={it.duration} avatar={it.done_by !== me.id} />
                    {it.due_date > it.resolved_date && <span className="done-anticipated">{anticipatedLabel(it.due_date)}</span>}
                  </>
                )
                return (
                  <div className="today-row done row-enter" key={`${it.task_id}|${it.due_date}`} style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
                    <span className="done-check">
                      <CheckIcon />
                    </span>
                    {it.task_active ? (
                      <button type="button" className="today-text row-open" aria-haspopup="dialog" onClick={() => sheet.open({ kind: 'acoes', item: it })}>
                        {text}
                      </button>
                    ) : (
                      // tarefa excluída: sem ações
                      <div className="today-text">{text}</div>
                    )}
                  </div>
                )
              })}
            </section>
          )
        })}

      {list?.next_cursor && (
        <div ref={sentinel} className="history-more">
          <button type="button" className="link-button" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? <span className="spinner dark" aria-label="Carregando" /> : 'Carregar mais'}
          </button>
        </div>
      )}

      {toast && <Toast key={toast.id} message={toast.message} onDismiss={() => setToast(null)} />}

      {current?.kind === 'acoes' && (
        <FeitaAcoesSheet
          title={current.item.title}
          detail={`Feita por ${doerName(byId(current.item.done_by), me)} · ${formatMinutes(current.item.duration)}`}
          closing={sheet.closing}
          busy={busy}
          onAdjust={() => sheet.open({ kind: 'feita', item: current.item })}
          onUndo={() => act(() => undoOcc(current.item.task_id, current.item.due_date), `${current.item.title}: voltou a ficar pendente`)}
          onDelete={current.item.unplanned ? () => remove(current.item) : undefined}
          onClose={sheet.close}
        />
      )}
      {current?.kind === 'feita' && (
        <FeitaSheet
          title={current.item.title}
          initial={current.item.duration}
          closing={sheet.closing}
          busy={busy}
          onSave={(m) =>
            act(() => adjustDuration(current.item.task_id, current.item.due_date, m), `${current.item.title}: contou ${formatMinutes(m)}`)
          }
          onKeep={sheet.close}
        />
      )}
    </main>
  )
}
