import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Skeleton } from '../components/Skeleton'
import Avatar from '../components/Avatar'
import { BackIcon, MinusIcon, PlusIcon } from '../components/icons'
import { ApiError, createTask, deleteTask, getTask, updateTask } from '../lib/api'
import { DAY_NAMES, dateLabel, everyLabel } from '../lib/recurrence'
import { useTone } from '../lib/theme'
import {
  MAX_DURATION,
  MAX_INTERVAL,
  type AssigneeMode,
  type Effort,
  type Freq,
  type RepeatFrom,
  type Task,
  type TaskInput,
} from '../lib/tasks'
import { useUsers } from '../lib/users-context'

// Visual: telas/NovaTarefa.dc.html (criar e editar usam a mesma tela)

type Form = {
  title: string
  /** texto do campo: aceita digitação livre e valida no salvar */
  duration: string
  effort: Effort
  freq: Freq
  interval: number
  repeatFrom: RepeatFrom
  weekdays: number[]
  monthDay: number
  month: number
  assigneeMode: AssigneeMode
  assignee: string
}

type Errors = Record<string, string>

const EFFORTS: Array<[Effort, string]> = [
  ['light', 'Leve'],
  ['medium', 'Médio'],
  ['heavy', 'Pesado'],
]
const FREQS: Array<[Freq, string]> = [
  ['daily', 'Diária'],
  ['weekly', 'Semanal'],
  ['monthly', 'Mensal'],
  ['yearly', 'Anual'],
]
const MODES: Array<[RepeatFrom, string, string]> = [
  ['due', 'Pela data prevista', 'Mantém o calendário. Se atrasar, as vezes acumulam.'],
  ['completion', 'A partir de quando foi feita', 'O prazo recomeça a contar depois de feita ou pulada.'],
]
const OWNERS: Array<[AssigneeMode, string]> = [
  ['fixed', 'Fixa'],
  ['alternating', 'Alternada'],
]
const DAY_LETTERS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']
const DURATION_STEP = 5
const DURATION_MIN_STEP = 5

function newForm(me: string): Form {
  const today = new Date()
  return {
    title: '',
    duration: '20',
    effort: 'light',
    freq: 'weekly',
    interval: 1,
    repeatFrom: 'due',
    weekdays: [today.getDay()],
    monthDay: today.getDate(),
    month: today.getMonth() + 1,
    assigneeMode: 'alternating',
    assignee: me,
  }
}

function fromTask(t: Task): Form {
  const today = new Date()
  return {
    title: t.title,
    duration: String(t.expected_duration),
    effort: t.effort,
    freq: t.freq,
    interval: t.interval,
    repeatFrom: t.repeat_from,
    weekdays: t.weekdays?.length ? t.weekdays : [today.getDay()],
    monthDay: t.month_day ?? today.getDate(),
    month: t.month ?? today.getMonth() + 1,
    assigneeMode: t.assignee_mode,
    assignee: t.assignee,
  }
}

/** Só manda os campos que valem para a repetição escolhida. */
function toInput(f: Form): TaskInput {
  const byDate = f.repeatFrom === 'due'
  return {
    title: f.title.trim(),
    expected_duration: Number(f.duration),
    effort: f.effort,
    freq: f.freq,
    interval: f.interval,
    repeat_from: f.repeatFrom,
    ...(byDate && f.freq === 'weekly' && { weekdays: [...f.weekdays].sort((a, b) => a - b) }),
    ...(byDate && (f.freq === 'monthly' || f.freq === 'yearly') && { month_day: f.monthDay }),
    ...(byDate && f.freq === 'yearly' && { month: f.month }),
    assignee_mode: f.assigneeMode,
    assignee: f.assignee,
  }
}

function parseDuration(s: string): number | null {
  if (!/^\d+$/.test(s)) return null
  const n = Number(s)
  return n >= 1 && n <= MAX_DURATION ? n : null
}

function validate(f: Form): Errors {
  const e: Errors = {}
  if (!f.title.trim()) e.title = 'Dê um nome à tarefa.'
  if (parseDuration(f.duration) === null) e.expected_duration = `A duração vai de 1 a ${MAX_DURATION} minutos.`
  if (f.repeatFrom === 'due' && f.freq === 'weekly' && f.weekdays.length === 0) e.weekdays = 'Escolha pelo menos um dia.'
  return e
}

const daysInMonth = (year: number, month: number) => new Date(year, month, 0).getDate()
const isLeap = (y: number) => daysInMonth(y, 2) === 29
const pad = (n: number) => String(n).padStart(2, '0')

/** Valor inicial do <input type="date"> a partir do dia (e mês) salvos. */
function pickerValue(freq: Freq, day: number, month: number): string {
  const today = new Date()
  let year = today.getFullYear()
  let m = freq === 'yearly' ? month : today.getMonth() + 1
  if (freq === 'monthly' && day > daysInMonth(year, m)) m = 1 // janeiro tem 31
  if (freq === 'yearly' && m === 2 && day === 29) while (!isLeap(year)) year++
  return `${year}-${pad(m)}-${pad(day)}`
}

export default function TarefaForm() {
  const { id } = useParams()
  const editing = id !== undefined
  const navigate = useNavigate()
  const { me, users } = useUsers()
  const tone = useTone()

  const [form, setForm] = useState<Form | null>(editing ? null : () => newForm(me.id))
  const [loadError, setLoadError] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!id) return
    let alive = true
    getTask(id)
      .then((t) => alive && setForm(fromTask(t)))
      .catch((err) => {
        if (!alive) return
        setLoadError(err instanceof ApiError && err.status === 404 ? 'Tarefa não encontrada.' : 'Não deu para abrir a tarefa.')
      })
    return () => {
      alive = false
    }
  }, [id])

  const title = editing ? 'Editar tarefa' : 'Nova tarefa'
  const header = (
    <header className="form-header">
      <Link to="/tarefas" aria-label="Voltar" className="icon-button">
        <BackIcon />
      </Link>
      <h1 className="form-title">{title}</h1>
    </header>
  )

  if (!form) {
    return (
      <main className="form-page">
        {header}
        {loadError ? <p className="page-note">{loadError}</p> : <FormSkeleton />}
      </main>
    )
  }

  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch })
  const byDate = form.repeatFrom === 'due'

  function stepDuration(delta: number) {
    const cur = parseDuration(form!.duration) ?? 20
    const next = Math.min(MAX_DURATION, Math.max(DURATION_MIN_STEP, cur + delta))
    set({ duration: String(next) })
  }

  function toggleDay(d: number) {
    const has = form!.weekdays.includes(d)
    set({ weekdays: has ? form!.weekdays.filter((x) => x !== d) : [...form!.weekdays, d] })
  }

  function pickDate(value: string) {
    const [, m, d] = value.split('-').map(Number)
    if (!m || !d) return
    set({ monthDay: d, month: m })
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (saving) return
    const local = validate(form!)
    setErrors(local)
    if (Object.keys(local).length) return
    setSaving(true)
    try {
      const input = toInput(form!)
      if (editing) await updateTask(id, input)
      else await createTask(input)
      navigate('/tarefas')
    } catch (err) {
      setSaving(false)
      if (err instanceof ApiError && err.status === 400 && Object.keys(err.fields).length) {
        setErrors(err.fields)
      } else {
        setErrors({ general: 'Não deu para salvar. Tente de novo.' })
      }
    }
  }

  async function remove() {
    if (!editing || saving) return
    if (!window.confirm('Excluir esta tarefa? Ela some da lista.')) return
    setSaving(true)
    try {
      await deleteTask(id)
      navigate('/tarefas')
    } catch {
      setSaving(false)
      setErrors({ general: 'Não deu para excluir. Tente de novo.' })
    }
  }

  const sectionKeys = ['title', 'expected_duration', 'effort', 'freq', 'interval', 'weekdays', 'month_day', 'month', 'repeat_from', 'assignee_mode', 'assignee']
  const otherErrors = Object.entries(errors)
    .filter(([k]) => !sectionKeys.includes(k))
    .map(([, v]) => v)
  const repetitionError = errors.freq || errors.interval || errors.weekdays || errors.month_day || errors.month
  const ownerName = users.find((u) => u.id === form.assignee)?.name ?? ''

  return (
    <main className="form-page">
      {header}
      <form className="form-body" onSubmit={submit} noValidate>
        <section className="form-section">
          <label htmlFor="titulo" className="section-title">
            Nome da tarefa
          </label>
          <input
            id="titulo"
            type="text"
            className="text-input"
            placeholder="Ex.: Lavar a louça"
            maxLength={80}
            value={form.title}
            onChange={(e) => set({ title: e.target.value })}
            aria-invalid={errors.title ? true : undefined}
          />
          <FieldError msg={errors.title} />
        </section>

        <section className="form-section">
          <div className="section-title">Duração média</div>
          <div className="stepper">
            <button type="button" className="stepper-button" aria-label="Menos 5 minutos" onClick={() => stepDuration(-DURATION_STEP)}>
              <MinusIcon />
            </button>
            <div className="stepper-value">
              <input
                className="stepper-input"
                inputMode="numeric"
                maxLength={3}
                aria-label="Duração média em minutos"
                value={form.duration}
                onChange={(e) => set({ duration: e.target.value.replace(/\D/g, '') })}
                onFocus={(e) => e.target.select()}
                aria-invalid={errors.expected_duration ? true : undefined}
              />
              <span className="stepper-unit"> min</span>
            </div>
            <button type="button" className="stepper-button" aria-label="Mais 5 minutos" onClick={() => stepDuration(DURATION_STEP)}>
              <PlusIcon />
            </button>
          </div>
          <div className="section-hint">É o tempo que conta quando alguém marca como feita.</div>
          <FieldError msg={errors.expected_duration} />
        </section>

        <section className="form-section">
          <div className="section-title">Esforço físico</div>
          <Segmented options={EFFORTS} value={form.effort} onChange={(effort) => set({ effort })} />
          <FieldError msg={errors.effort} />
        </section>

        <section className="form-section form-section-roomy">
          <div className="section-title">Repetição</div>
          <Segmented options={FREQS} value={form.freq} onChange={(freq) => set({ freq })} tight />
          <div className="every-row">
            <span className="every-label">A cada</span>
            <div className="every-controls">
              <button type="button" className="round-button" aria-label="Diminuir" onClick={() => set({ interval: Math.max(1, form.interval - 1) })}>
                <MinusIcon size={18} />
              </button>
              <span className="every-value">{everyLabel(form.freq, form.interval)}</span>
              <button type="button" className="round-button" aria-label="Aumentar" onClick={() => set({ interval: Math.min(MAX_INTERVAL, form.interval + 1) })}>
                <PlusIcon size={18} />
              </button>
            </div>
          </div>

          {byDate && form.freq === 'weekly' && (
            <div className="weekdays">
              {DAY_LETTERS.map((letter, d) => (
                <button
                  key={d}
                  type="button"
                  aria-label={DAY_NAMES[d]}
                  aria-pressed={form.weekdays.includes(d)}
                  className="day-chip"
                  onClick={() => toggleDay(d)}
                >
                  {letter}
                </button>
              ))}
            </div>
          )}
          {byDate && (form.freq === 'monthly' || form.freq === 'yearly') && (
            <label className="date-pick">
              <span>{dateLabel(form.freq, form.monthDay, form.month)}</span>
              <span className="date-pick-action">Mudar</span>
              <input
                type="date"
                aria-label="Escolher data"
                className="date-pick-input"
                value={pickerValue(form.freq, form.monthDay, form.month)}
                onChange={(e) => pickDate(e.target.value)}
                onClick={(e) => {
                  const el = e.currentTarget
                  try {
                    if ('showPicker' in el) el.showPicker()
                  } catch {
                    /* navegador sem showPicker: o toque já abre o seletor */
                  }
                }}
              />
            </label>
          )}
          <FieldError msg={repetitionError} />

          <div className="subsection-title">Contar a próxima</div>
          {MODES.map(([value, label, hint]) => (
            <button
              key={value}
              type="button"
              aria-pressed={form.repeatFrom === value}
              className="option-card"
              onClick={() => set({ repeatFrom: value })}
            >
              <span className="option-dot" />
              <span className="option-text">
                <span className="option-label">{label}</span>
                <span className="option-hint">{hint}</span>
              </span>
            </button>
          ))}
          <FieldError msg={errors.repeat_from} />
        </section>

        <section className="form-section form-section-roomy">
          <div className="section-title">Quem faz</div>
          <Segmented options={OWNERS} value={form.assigneeMode} onChange={(assigneeMode) => set({ assigneeMode })} />
          <div className="person-question">
            {form.assigneeMode === 'fixed' ? 'Quem?' : editing ? 'De quem é a vez?' : 'Quem começa?'}
          </div>
          <div className="people">
            {users.map((u) => {
              const on = form.assignee === u.id
              return (
                <button
                  key={u.id}
                  type="button"
                  aria-pressed={on}
                  className="person-button"
                  style={on ? { borderColor: tone(u).solid, background: tone(u).bg } : undefined}
                  onClick={() => set({ assignee: u.id })}
                >
                  <Avatar user={u} size={32} />
                  {u.name}
                </button>
              )
            })}
          </div>
          <div className="section-hint">
            {form.assigneeMode === 'fixed'
              ? `A tarefa aparece sempre no painel de ${ownerName}.`
              : 'Depois de cada vez feita, a próxima vai para quem não fez.'}
          </div>
          <FieldError msg={errors.assignee_mode || errors.assignee} />
        </section>

        <div className="form-actions">
          {otherErrors.map((msg) => (
            <FieldError key={msg} msg={msg} />
          ))}
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Salvando…' : 'Salvar tarefa'}
          </button>
          {editing && (
            <button type="button" className="link-button danger" onClick={remove} disabled={saving}>
              Excluir tarefa
            </button>
          )}
        </div>
      </form>
    </main>
  )
}

function FieldError({ msg }: { msg?: string }) {
  return msg ? <p className="field-error">{msg}</p> : null
}

function Segmented<T extends string>({
  options,
  value,
  onChange,
  tight,
}: {
  options: Array<[T, string]>
  value: T
  onChange: (v: T) => void
  tight?: boolean
}): ReactNode {
  return (
    <div className={`segmented${tight ? ' segmented-tight' : ''}`}>
      {options.map(([v, label]) => (
        <button key={v} type="button" aria-pressed={value === v} className="segment" onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  )
}

/** Blocos do formulário enquanto a tarefa carrega. */
function FormSkeleton() {
  return (
    <div className="form-skeleton" role="status" aria-label="Carregando">
      {[56, 120, 96, 140].map((h, i) => (
        <Skeleton key={i} height={h} radius={24} style={{ display: 'block', animationDelay: `${i * 80}ms` }} />
      ))}
    </div>
  )
}
