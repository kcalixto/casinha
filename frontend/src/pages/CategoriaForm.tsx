import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import CategoryTile from '../components/CategoryTile'
import { Skeleton } from '../components/Skeleton'
import { BackIcon } from '../components/icons'
import { ApiError } from '../lib/api'
import { COLORS, ICONS, colorName } from '../lib/category-options'
import { deleteCategory, getCategory, moveCategory, saveCategory } from '../lib/categories'
import { useCategories } from '../lib/categories-context'

// Sem mockup: segue os tokens e o formulário de tarefa.

type Form = { name: string; color: string; icon: string }
type Errors = Record<string, string>

const MAX_NAME = 30
const plural = (n: number) => (n === 1 ? '1 tarefa usa' : `${n} tarefas usam`)

export default function CategoriaForm() {
  const { id } = useParams()
  const editing = id !== undefined
  const navigate = useNavigate()
  const { categories, reload } = useCategories()

  const [form, setForm] = useState<Form | null>(editing ? null : { name: '', color: COLORS[0], icon: ICONS[0].name })
  const [inUse, setInUse] = useState(0)
  const [loadError, setLoadError] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  const [moveTo, setMoveTo] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!id) return
    let alive = true
    getCategory(id)
      .then(({ category: c, in_use }) => {
        if (!alive) return
        setForm({ name: c.name, color: c.color, icon: c.icon })
        setInUse(in_use)
      })
      .catch((err) => {
        if (!alive) return
        setLoadError(err instanceof ApiError && err.status === 404 ? 'Categoria não encontrada.' : 'Não deu para abrir a categoria.')
      })
    return () => {
      alive = false
    }
  }, [id])

  const header = (
    <header className="form-header">
      <Link to="/ajustes/categorias" aria-label="Voltar" className="icon-button">
        <BackIcon />
      </Link>
      <h1 className="form-title">{editing ? 'Editar categoria' : 'Nova categoria'}</h1>
    </header>
  )

  if (!form) {
    return (
      <main className="form-page">
        {header}
        {loadError ? (
          <p className="page-note">{loadError}</p>
        ) : (
          <div className="form-skeleton" role="status" aria-label="Carregando">
            {[88, 120, 240].map((h, i) => (
              <Skeleton key={i} height={h} radius={24} style={{ display: 'block', animationDelay: `${i * 80}ms` }} />
            ))}
          </div>
        )}
      </main>
    )
  }

  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch })
  const others = categories.filter((c) => c.id !== id)
  const target = others.find((c) => c.id === moveTo) ?? others[0]

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!form!.name.trim()) {
      setErrors({ name: 'Dê um nome à categoria.' })
      return
    }
    setErrors({})
    setBusy(true)
    try {
      await saveCategory(id, { name: form!.name.trim(), color: form!.color, icon: form!.icon })
      await reload()
      navigate('/ajustes/categorias')
    } catch (err) {
      setBusy(false)
      if (err instanceof ApiError && err.status === 400 && Object.keys(err.fields).length) setErrors(err.fields)
      else setErrors({ general: 'Não deu para salvar. Tente de novo.' })
    }
  }

  async function moveAll() {
    if (!id || !target || busy) return
    setBusy(true)
    try {
      const moved = await moveCategory(id, target.id)
      const { in_use } = await getCategory(id)
      setInUse(in_use)
      setNotice(`${moved === 1 ? '1 tarefa foi' : `${moved} tarefas foram`} para ${target.name}.`)
      setErrors({})
    } catch {
      setErrors({ general: 'Não deu para mover. Tente de novo.' })
    }
    setBusy(false)
  }

  async function remove() {
    if (!id || busy) return
    if (!window.confirm('Excluir esta categoria?')) return
    setBusy(true)
    try {
      await deleteCategory(id)
      await reload()
      navigate('/ajustes/categorias')
    } catch (err) {
      setBusy(false)
      setErrors({ general: err instanceof ApiError && err.status === 409 ? err.message : 'Não deu para excluir. Tente de novo.' })
    }
  }

  return (
    <main className="form-page">
      {header}
      <form className="form-body" onSubmit={submit} noValidate>
        <div className="form-section category-preview">
          <CategoryTile color={form.color} icon={form.icon} size={56} />
          <span className="category-preview-name">{form.name.trim() || 'Nome da categoria'}</span>
        </div>

        <section className="form-section">
          <label htmlFor="categoria-nome" className="section-title">
            Nome
          </label>
          <input
            id="categoria-nome"
            type="text"
            className="text-input"
            placeholder="Ex.: Cozinha"
            maxLength={MAX_NAME}
            value={form.name}
            onChange={(e) => set({ name: e.target.value })}
            aria-invalid={errors.name ? true : undefined}
          />
          <FieldError msg={errors.name} />
        </section>

        <fieldset className="form-section">
          <legend className="section-title">Cor</legend>
          <div className="swatch-grid">
            {COLORS.map((hex) => {
              const on = form.color === hex
              return (
                <label key={hex} className="swatch" style={on ? { borderColor: hex } : undefined}>
                  <input type="radio" name="color" className="visually-hidden" aria-label={colorName(hex)} checked={on} onChange={() => set({ color: hex })} />
                  <span className="swatch-dot" style={{ background: hex }} />
                </label>
              )
            })}
          </div>
          <FieldError msg={errors.color} />
        </fieldset>

        <fieldset className="form-section">
          <legend className="section-title">Ícone</legend>
          <div className="icon-grid">
            {ICONS.map(({ name, Icon, label }) => {
              const on = form.icon === name
              return (
                <label key={name} className="icon-option" style={on ? { borderColor: form.color, color: form.color } : undefined}>
                  <input type="radio" name="icon" className="visually-hidden" aria-label={label} checked={on} onChange={() => set({ icon: name })} />
                  <Icon size={22} strokeWidth={2} aria-hidden="true" />
                </label>
              )
            })}
          </div>
          <FieldError msg={errors.icon} />
        </fieldset>

        {editing && inUse > 0 && (
          <section className="form-section">
            <div className="section-title">Excluir categoria</div>
            <p className="section-hint">{plural(inUse)} esta categoria. Mova tudo para outra antes de excluir.</p>
            {others.length === 0 ? (
              <p className="section-hint">Crie outra categoria para mover as tarefas.</p>
            ) : (
              <>
                <select aria-label="Mover para" className="text-input" value={target?.id} onChange={(e) => setMoveTo(e.target.value)}>
                  {others.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn-secondary" onClick={moveAll} disabled={busy}>
                  Mover tudo para {target?.name}
                </button>
              </>
            )}
          </section>
        )}

        <div className="form-actions">
          <p role="status" className="section-hint category-notice">
            {notice}
          </p>
          <FieldError msg={errors.general} />
          <button type="submit" className="btn-primary" disabled={busy}>
            Salvar categoria
          </button>
          {editing && inUse === 0 && (
            <button type="button" className="link-button danger" onClick={remove} disabled={busy}>
              Excluir categoria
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
