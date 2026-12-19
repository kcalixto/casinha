import { useEffect, useState } from 'react'
import Avatar from '../components/Avatar'
import { ChevronIcon } from '../components/icons'
import { Skeleton } from '../components/Skeleton'
import { todaySP } from '../lib/history'
import { countLabel, fetchHours, hoursLabel, periodOf, type PeriodKind, type Total } from '../lib/hours'
import { useTone } from '../lib/theme'
import { useUsers } from '../lib/users-context'

// `key` diz de qual busca é o resultado: se não é a do período atual, está carregando.
type Result = { key: string; status: 'error' } | { key: string; status: 'ok'; totals: Total[] }
type State = { status: 'loading' } | Result

const KINDS: { kind: PeriodKind; label: string }[] = [
  { kind: 'week', label: 'Semana' },
  { kind: 'month', label: 'Mês' },
]

// Visual: telas/Horas.dc.html. Só o total de cada pessoa, sem comparação.
export default function Horas() {
  const { users } = useUsers()
  const tone = useTone()
  const [kind, setKind] = useState<PeriodKind>('week')
  const [offset, setOffset] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const period = periodOf(kind, offset, todaySP())
  const key = `${period.from}|${period.to}|${attempt}`
  const state: State = result?.key === key ? result : { status: 'loading' }

  useEffect(() => {
    let alive = true
    const [from, to] = key.split('|')
    fetchHours(from, to)
      .then((d) => alive && setResult({ key, status: 'ok', totals: d.totals }))
      .catch(() => alive && setResult({ key, status: 'error' }))
    return () => {
      alive = false
    }
  }, [key])

  function pickKind(k: PeriodKind) {
    setKind(k)
    setOffset(0)
  }

  const totalOf = (id: string) => (state.status === 'ok' ? state.totals.find((t) => t.user === id) : undefined) ?? { user: id, minutes: 0, count: 0 }

  return (
    <main className="page page-enter hours-page">
      <header className="page-header">
        <h1 className="title">Horas</h1>
        <p className="page-subtitle">Tempo de casa de cada um</p>
      </header>

      <div className="segmented hours-segmented" role="group" aria-label="Período">
        {KINDS.map((k) => (
          <button key={k.kind} type="button" className="segment" aria-pressed={kind === k.kind} onClick={() => pickKind(k.kind)}>
            {k.label}
          </button>
        ))}
      </div>

      <div className="hours-nav">
        <button type="button" className="hours-arrow" aria-label="Período anterior" onClick={() => setOffset((o) => o - 1)}>
          <ChevronIcon left />
        </button>
        <span className="hours-range">{period.label}</span>
        <button type="button" className="hours-arrow" aria-label="Próximo período" disabled={offset >= 0} onClick={() => setOffset((o) => Math.min(0, o + 1))}>
          <ChevronIcon />
        </button>
      </div>

      {state.status === 'error' ? (
        <div className="page-note">
          <p>Não deu para carregar as horas.</p>
          <button type="button" className="link-button" onClick={() => setAttempt((n) => n + 1)}>
            Tentar de novo
          </button>
        </div>
      ) : (
        <div className="hours-cards" role={state.status === 'loading' ? 'status' : undefined} aria-label={state.status === 'loading' ? 'Carregando' : undefined}>
          {users.map((u) => {
            const t = totalOf(u.id)
            return (
              <section key={u.id} className="hours-card" aria-label={u.name} style={{ background: tone(u).bg }}>
                <div className="hours-who">
                  <Avatar user={u} size={40} />
                  <span className="hours-name">{u.name}</span>
                </div>
                {state.status === 'ok' ? (
                  <div className="hours-numbers" key={key}>
                    <div className="hours-total">{hoursLabel(t.minutes)}</div>
                    <div className="hours-count" style={{ color: tone(u).fg }}>
                      {countLabel(t.count)}
                    </div>
                  </div>
                ) : (
                  <div className="hours-numbers">
                    <Skeleton width={150} height={48} radius={12} />
                    <Skeleton width={120} height={14} />
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}

      <p className="hours-note">Soma o tempo de cada tarefa feita. Tarefas puladas não contam.</p>
    </main>
  )
}
