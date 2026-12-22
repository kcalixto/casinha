import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ApiError, listTasks } from '../lib/api'
import { dayLabel } from '../lib/history'
import { EFFORTS, type Effort, type Task } from '../lib/tasks'
import { useTone } from '../lib/theme'
import type { Occ } from '../lib/today'
import { UNPLANNED_MAX_DURATION, createUnplanned, type UnplannedInput } from '../lib/unplanned'
import { useUsers } from '../lib/users-context'
import Avatar from './Avatar'
import CategoryPicker from './CategoryPicker'
import DurationStepper, { parseMinutes } from './DurationStepper'
import Segmented from './Segmented'
import Sheet from './Sheet'

type Props = {
  /** quem fez, já marcado: o dono do painel aberto */
  doneBy: string
  /** hoje em São Paulo (YYYY-MM-DD): valor inicial e máximo da data */
  today: string
  closing?: boolean
  onSaved: (occ: Occ, input: UnplannedInput) => void
  onClose: () => void
}

const MAX_SUGGESTIONS = 4

/** Sem acento e sem caixa, para a busca das sugestões. */
function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

/** Folha "Tarefa imprevista": registra algo feito que não está cadastrado. */
export default function ImprevistaSheet({ doneBy, today, closing, onSaved, onClose }: Props) {
  const { users } = useUsers()
  const tone = useTone()
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(today)
  const [duration, setDuration] = useState('20')
  const [effort, setEffort] = useState<Effort>('light')
  const [who, setWho] = useState(doneBy)
  const [categoryId, setCategoryId] = useState('')
  const [tasks, setTasks] = useState<Task[]>([])
  const [picked, setPicked] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let alive = true
    listTasks()
      .then((list) => alive && setTasks(list))
      .catch(() => {
        /* sem sugestões: o nome continua livre */
      })
    return () => {
      alive = false
    }
  }, [])

  const suggestions = useMemo(() => {
    const q = fold(title)
    if (!q || picked) return []
    return tasks.filter((t) => fold(t.title).includes(q)).slice(0, MAX_SUGGESTIONS)
  }, [title, tasks, picked])

  function pick(t: Task) {
    setTitle(t.title)
    setDuration(String(t.expected_duration))
    setEffort(t.effort)
    if (t.category_id) setCategoryId(t.category_id)
    setPicked(true)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (saving) return
    const local: Record<string, string> = {}
    const minutes = parseMinutes(duration, UNPLANNED_MAX_DURATION)
    if (!title.trim()) local.title = 'Dê um nome à tarefa.'
    if (minutes === null) local.duration = `A duração vai de 1 a ${UNPLANNED_MAX_DURATION} minutos.`
    if (!date) local.date = 'Escolha a data.'
    else if (date > today) local.date = 'A data não pode ser no futuro.'
    if (!categoryId) local.category_id = 'Escolha a categoria.'
    setErrors(local)
    if (Object.keys(local).length) return
    const input: UnplannedInput = { title: title.trim(), date, duration: minutes!, effort, done_by: who, category_id: categoryId }
    setSaving(true)
    try {
      const occ = await createUnplanned(input)
      onSaved(occ, input)
    } catch (err) {
      setSaving(false)
      if (err instanceof ApiError && err.status === 400 && Object.keys(err.fields).length) setErrors(err.fields)
      else setErrors({ general: 'Não deu para registrar. Tente de novo.' })
    }
  }

  const known = ['title', 'date', 'duration', 'effort', 'done_by', 'category_id']
  const others = Object.entries(errors).filter(([k]) => !known.includes(k))

  return (
    <Sheet label="Tarefa imprevista" onClose={onClose} closing={closing}>
      <form className="imprevista" onSubmit={submit} noValidate>
        <div className="imprevista-head">
          <h1 className="sheet-title">Tarefa imprevista</h1>
          <p className="acoes-sub">Algo feito que não está na lista. Conta nas horas.</p>
        </div>

        <div className="imprevista-field">
          <label htmlFor="imprevista-nome" className="section-title">
            Nome
          </label>
          <input
            id="imprevista-nome"
            type="text"
            className="text-input"
            placeholder="Ex.: Lavar o tapete"
            maxLength={80}
            autoComplete="off"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              setPicked(false)
            }}
            aria-invalid={errors.title ? true : undefined}
          />
          {suggestions.length > 0 && (
            <div className="imprevista-suggestions" aria-label="Tarefas cadastradas">
              {suggestions.map((t) => (
                <button key={t.id} type="button" className="imprevista-suggestion" aria-label={`Usar ${t.title}`} onClick={() => pick(t)}>
                  {t.title}
                </button>
              ))}
            </div>
          )}
          <FieldError msg={errors.title} />
        </div>

        <div className="imprevista-field">
          <div className="section-title">Categoria</div>
          <CategoryPicker name="imprevista-categoria" value={categoryId} onChange={setCategoryId} />
          <FieldError msg={errors.category_id} />
        </div>

        <div className="imprevista-field">
          <div className="section-title">Quando</div>
          <label className="date-pick">
            <span>{date ? dayLabel(date, today) : 'Escolha a data'}</span>
            <span className="date-pick-action">Mudar</span>
            <input
              type="date"
              aria-label="Escolher a data"
              className="date-pick-input"
              max={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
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
          <FieldError msg={errors.date} />
        </div>

        <div className="imprevista-field">
          <div className="section-title">Quanto tempo levou</div>
          <DurationStepper
            value={duration}
            onChange={setDuration}
            max={UNPLANNED_MAX_DURATION}
            label="Duração em minutos"
            invalid={!!errors.duration}
          />
          <FieldError msg={errors.duration} />
        </div>

        <div className="imprevista-field">
          <div className="section-title">Esforço físico</div>
          <Segmented options={EFFORTS} value={effort} onChange={setEffort} />
          <FieldError msg={errors.effort} />
        </div>

        <div className="imprevista-field">
          <div className="section-title">Quem fez</div>
          <div className="people">
            {users.map((u) => {
              const on = who === u.id
              return (
                <button
                  key={u.id}
                  type="button"
                  aria-pressed={on}
                  className="person-button"
                  style={on ? { borderColor: tone(u).solid, background: tone(u).bg } : undefined}
                  onClick={() => setWho(u.id)}
                >
                  <Avatar user={u} size={32} />
                  {u.name}
                </button>
              )
            })}
          </div>
          <FieldError msg={errors.done_by} />
        </div>

        {others.map(([k, msg]) => (
          <FieldError key={k} msg={msg} />
        ))}
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? 'Registrando…' : 'Registrar'}
        </button>
      </form>
    </Sheet>
  )
}

function FieldError({ msg }: { msg?: string }) {
  return msg ? <p className="field-error">{msg}</p> : null
}
