import { useEffect, useState } from 'react'
import Avatar from '../components/Avatar'
import CategoriaHorasSheet from '../components/CategoriaHorasSheet'
import CategoryFilter from '../components/CategoryFilter'
import CategoryTile from '../components/CategoryTile'
import { ChevronIcon } from '../components/icons'
import MesSheet from '../components/MesSheet'
import Pizza from '../components/Pizza'
import { Skeleton } from '../components/Skeleton'
import { useCategories } from '../lib/categories-context'
import { todaySP } from '../lib/history'
import {
  addMonths,
  byCategory,
  fetchHours,
  filterEntries,
  forecastOnly,
  hoursLabel,
  monthLabel,
  percent,
  progress,
  type Entry,
  type HoursFilter,
  type Slice,
} from '../lib/hours'
import type { User } from '../lib/session'
import { useTone } from '../lib/theme'
import { windowEnd } from '../lib/today'
import { useClosable } from '../lib/use-closable'
import { useUsers } from '../lib/users-context'

/** `key` diz de qual busca é o resultado: se não é a de agora, está carregando. `entries` null = falhou. */
type Result = { key: string; entries: Entry[] | null }

// Em que o tempo do mês foi gasto e quanto do esperado cada um já fez. Sem
// mockup: telas/Horas.dc.html é da versão anterior.
export default function Horas() {
  const { users } = useUsers()
  const { categories, byId: categoryOf, loaded, reload } = useCategories()
  const today = todaySP()
  const current = today.slice(0, 7)
  const last = windowEnd(today).slice(0, 7)
  const [month, setMonth] = useState(current)
  const [filter, setFilter] = useState<HoursFilter>({ user: '', categories: [] })
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  /** o valor é o número da abertura: a folha reaberta na saída recomeça do mês da tela */
  const monthSheet = useClosable<number>()
  const past = month < current
  const future = month > current
  // o dia entra porque o que está em aberto é contado de hoje em diante
  const key = `${month}|${today}|${attempt}`
  const fetched = result?.key === key && loaded ? result.entries : undefined
  // falta uma categoria: é nova, do outro aparelho, ou a lista não carregou
  const missing = !!fetched?.some((e) => e.category_id && !categoryOf(e.category_id))
  // sem a lista, tudo apareceria como "Sem categoria"
  const entries = missing && categories.length === 0 ? null : fetched

  useEffect(() => {
    let alive = true
    fetchHours(month, !past)
      .then((list) => alive && setResult({ key, entries: list }))
      .catch(() => alive && setResult({ key, entries: null }))
    return () => {
      alive = false
    }
  }, [month, past, key])

  useEffect(() => {
    if (missing) void reload()
  }, [missing, reload])

  return (
    <main className="page page-enter">
      <header className="page-header">
        <h1 className="title">Horas</h1>
        <p className="page-subtitle">Tempo de casa de cada um</p>
      </header>

      <div className="hours-nav">
        <button type="button" className="hours-arrow" aria-label="Mês anterior" onClick={() => setMonth(addMonths(month, -1))}>
          <ChevronIcon left />
        </button>
        <button type="button" className="hours-month" aria-haspopup="dialog" onClick={() => monthSheet.open((monthSheet.value ?? 0) + 1)}>
          {monthLabel(month)}
          <ChevronIcon size={16} down />
        </button>
        <button type="button" className="hours-arrow" aria-label="Próximo mês" disabled={month >= last} onClick={() => setMonth(addMonths(month, 1))}>
          <ChevronIcon />
        </button>
      </div>

      <div className="hours-segmented segmented" role="group" aria-label="Pessoa">
        {[{ id: '', name: 'Todos' }, ...users].map((u) => (
          <button key={u.id || 'all'} type="button" className="segment" aria-pressed={filter.user === u.id} onClick={() => setFilter({ ...filter, user: u.id })}>
            {u.name}
          </button>
        ))}
      </div>
      <div className="filter-chips">
        <CategoryFilter value={filter.categories} onChange={(categories) => setFilter({ ...filter, categories })} />
      </div>

      {entries === undefined && <HoursSkeleton />}
      {entries === null && (
        <div className="page-note">
          <p>Não deu para carregar as horas.</p>
          <button type="button" className="link-button" onClick={() => setAttempt((n) => n + 1)}>
            Tentar de novo
          </button>
        </div>
      )}
      {entries && (
        <div key={key} className="panel-fade">
          <Breakdown month={month} entries={entries} filter={filter} future={future} />
          <section className="hours-block" aria-label={past ? 'Feito' : 'Feito e esperado'}>
            <h2 className="hours-title">{past ? 'Feito' : 'Feito e esperado'}</h2>
            <ul className="hours-list">
              {users
                .filter((u) => !filter.user || u.id === filter.user)
                .map((u) => (
                  <Person key={u.id} user={u} entries={filterEntries(entries, filter, categoryOf)} past={past} />
                ))}
            </ul>
          </section>
          <p className="hours-note">
            Soma o tempo de cada tarefa feita. Tarefas puladas não contam.
            {!past && ' O esperado inclui a duração média das que estão em aberto até o fim do mês.'}
          </p>
        </div>
      )}

      {monthSheet.value && (
        <MesSheet
          key={monthSheet.value}
          value={month}
          last={last}
          closing={monthSheet.closing}
          onPick={(m) => {
            monthSheet.close()
            setMonth(m)
          }}
          onClose={monthSheet.close}
        />
      )}
    </main>
  )
}

type BreakdownProps = { month: string; entries: Entry[]; filter: HoursFilter; future: boolean }

/** A pizza e a lista das categorias: o feito ou, num mês que ainda não chegou, o previsto. */
function Breakdown({ month, entries, filter, future }: BreakdownProps) {
  const { byId: userOf } = useUsers()
  const { byId: categoryOf } = useCategories()
  const sheet = useClosable<Slice>()
  const counted = future ? forecastOnly(entries) : entries
  const slices = byCategory(filterEntries(counted, filter, categoryOf), categoryOf)
  const total = slices.reduce((sum, s) => sum + s.minutes, 0)
  const title = future ? 'Previsto por categoria' : 'Por categoria'
  let empty = 'Nada com esses filtros.'
  if (!counted.some((e) => e.minutes > 0)) empty = future ? 'Nada previsto neste mês.' : 'Nada feito neste mês.'
  return (
    <section className="hours-block" aria-label={title}>
      <h2 className="hours-title">{title}</h2>
      {slices.length === 0 ? (
        <p className="page-note" role="status">
          {empty}
        </p>
      ) : (
        <>
          <p className="hours-total">{hoursLabel(total)}</p>
          <Pizza slices={slices} onPick={sheet.open} />
          <ul className="hours-list">
            {slices.map((s) => (
              <li key={s.category.id}>
                <button type="button" className="hours-category" aria-haspopup="dialog" onClick={() => sheet.open(s)}>
                  <CategoryTile color={s.category.color} icon={s.category.icon} size={36} />
                  <span className="hours-name">{s.category.name}</span>
                  <span className="hours-amount">
                    <span className="hours-value">{hoursLabel(s.minutes)}</span>
                    <span className="hours-detail">{percent(s.minutes, total)}%</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {sheet.value && (
        <CategoriaHorasSheet
          slice={sheet.value}
          detail={[monthLabel(month), userOf(filter.user)?.name, `${future ? 'previsto: ' : ''}${hoursLabel(sheet.value.minutes)}`].filter(Boolean).join(' · ')}
          closing={sheet.closing}
          onClose={sheet.close}
        />
      )}
    </section>
  )
}

/** O feito de uma pessoa contra o próprio esperado. No mês passado não há nada em aberto: só o feito. */
function Person({ user, entries, past }: { user: User; entries: Entry[]; past: boolean }) {
  const tone = useTone()(user)
  const { done, expected } = progress(entries, user.id)
  const width = `${percent(done, expected)}%`
  return (
    <li className="hours-person">
      <Avatar user={user} size={40} />
      <span className="hours-name">{user.name}</span>
      {past && <span className="hours-value">{hoursLabel(done)}</span>}
      {!past && expected === 0 && <span className="hours-detail">Nada previsto</span>}
      {!past && expected > 0 && (
        <>
          <span className="hours-value">{width}</span>
          <span className="hours-bar" aria-hidden="true" style={{ background: tone.bg }}>
            <span style={{ width, background: tone.solid }} />
          </span>
          <span className="hours-detail hours-of">
            {hoursLabel(done)} de {hoursLabel(expected)}
          </span>
        </>
      )}
    </li>
  )
}

function HoursSkeleton() {
  return (
    <div role="status" aria-label="Carregando">
      <div className="hours-block">
        <Skeleton width={150} height={22} />
        <Skeleton width={120} height={34} radius={12} />
        <Skeleton width={220} height={220} radius={110} style={{ alignSelf: 'center' }} />
        <Skeleton height={44} radius={12} />
        <Skeleton height={44} radius={12} />
      </div>
      <div className="hours-block">
        <Skeleton width={150} height={22} />
        <Skeleton height={60} radius={12} />
        <Skeleton height={60} radius={12} />
      </div>
    </div>
  )
}
