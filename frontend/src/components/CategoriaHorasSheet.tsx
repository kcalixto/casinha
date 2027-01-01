import CategoryTile from './CategoryTile'
import Sheet from './Sheet'
import { byTask, hoursLabel, timesLabel, type Slice } from '../lib/hours'

type Props = {
  slice: Slice
  /** de que mês e de quem: "Dezembro de 2026 · Ana · 3h 20min" */
  detail: string
  closing?: boolean
  onClose: () => void
}

/** Tocar numa categoria em Horas: uma linha por tarefa dela, com quantas vezes e quanto tempo. */
export default function CategoriaHorasSheet({ slice: { category, entries }, detail, closing, onClose }: Props) {
  return (
    <Sheet label={category.name} onClose={onClose} closing={closing}>
      <div className="acoes-head hours-sheet-head">
        <CategoryTile color={category.color} icon={category.icon} />
        <div>
          <h1 className="sheet-title">{category.name}</h1>
          <p className="acoes-sub">{detail}</p>
        </div>
      </div>
      {/* com foco, a lista comprida rola pelo teclado */}
      <ul className="hours-list hours-tasks" aria-label="Tarefas" tabIndex={0}>
        {byTask(entries).map((t) => (
          <li key={t.id} className="hours-task">
            <span className="hours-name">
              <span className="today-name-row">
                <span>{t.title}</span>
                {t.unplanned && <span className="unplanned-tag">Imprevista</span>}
              </span>
              <span className="hours-detail">{timesLabel(t.count)}</span>
            </span>
            <span className="hours-value">{hoursLabel(t.minutes)}</span>
          </li>
        ))}
      </ul>
      <button type="button" className="sheet-close" onClick={onClose}>
        Fechar
      </button>
    </Sheet>
  )
}
