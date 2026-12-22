package occurrences

import (
	"context"
	"sort"
	"sync"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

// KindDone marca as feitas no history-index.
const KindDone = "done"

const (
	StatusPending   = "pending" // só no GET /today; não é gravado
	StatusDelegated = "delegated"
	StatusDone      = "done"
	StatusSkipped   = "skipped"
)

// Occurrence é o registro de uma ocorrência com estado (delegada, feita,
// pulada). Pendente comum não tem registro: sai da série da tarefa.
type Occurrence struct {
	TaskID  string `json:"task_id" dynamodbav:"task_id"`
	DueDate string `json:"due_date" dynamodbav:"due_date"`
	Status  string `json:"status" dynamodbav:"status"`
	// Assignee é de quem é a ocorrência (o painel onde aparece).
	Assignee string `json:"assignee" dynamodbav:"assignee"`

	DoneBy   string `json:"done_by,omitempty" dynamodbav:"done_by,omitempty"`
	Duration int    `json:"duration,omitempty" dynamodbav:"duration,omitempty"` // minutos
	Effort   string `json:"effort,omitempty" dynamodbav:"effort,omitempty"`     // cópia da tarefa na conclusão
	Title    string `json:"title,omitempty" dynamodbav:"title,omitempty"`       // cópia da tarefa na conclusão

	ResolvedBy   string `json:"resolved_by,omitempty" dynamodbav:"resolved_by,omitempty"`
	ResolvedDate string `json:"resolved_date,omitempty" dynamodbav:"resolved_date,omitempty"` // YYYY-MM-DD em SP
	ResolvedAt   string `json:"resolved_at,omitempty" dynamodbav:"resolved_at,omitempty"`     // RFC3339

	// Kind = "done" só enquanto a ocorrência está feita: é a chave (esparsa)
	// do history-index.
	Kind string `json:"-" dynamodbav:"kind,omitempty"`

	// Unplanned marca a tarefa imprevista: feita avulsa, sem tarefa
	// (task_id = "unplanned:<uuid>").
	Unplanned bool `json:"unplanned,omitempty" dynamodbav:"unplanned,omitempty"`
	// CategoryID só na imprevista (a tarefa cadastrada usa a da tarefa).
	CategoryID string `json:"category_id,omitempty" dynamodbav:"category_id,omitempty"`

	// Prev guarda o estado anterior para o Desfazer.
	Prev *Snapshot `json:"-" dynamodbav:"prev,omitempty"`
}

func (o Occurrence) resolved() bool { return o.Status == StatusDone || o.Status == StatusSkipped }

// Snapshot é o estado antes de uma resolução.
type Snapshot struct {
	OccStatus          string `dynamodbav:"occ_status,omitempty"` // "" = pendente sem registro
	OccAssignee        string `dynamodbav:"occ_assignee,omitempty"`
	TaskAssignee       string `dynamodbav:"task_assignee"`
	TaskSettledThrough string `dynamodbav:"task_settled_through,omitempty"`
	TaskNextDue        string `dynamodbav:"task_next_due,omitempty"`
	TaskLastResolved   string `dynamodbav:"task_last_resolved,omitempty"`
}

// Store guarda os registros de ocorrência. Commit é atômico: grava a tarefa
// (se a versão ainda é prevVersion) e a ocorrência juntas.
type Store interface {
	// ListOccurrences devolve as ocorrências da tarefa com due_date > after
	// ("" = todas), em ordem de data.
	ListOccurrences(ctx context.Context, taskID, after string) ([]Occurrence, error)
	GetOccurrence(ctx context.Context, taskID, due string) (Occurrence, bool, error)
	// ListResolvedOn devolve as resolvidas (feitas ou puladas) na data.
	ListResolvedOn(ctx context.Context, date string) ([]Occurrence, error)
	// ListHistory devolve até limit feitas (kind = done), mais recentes
	// primeiro, com o filtro f. cursor/next = posição opaca ("" =
	// início/fim); ErrInvalidCursor se não decodifica.
	ListHistory(ctx context.Context, f HistoryFilter, cursor string, limit int) ([]Occurrence, string, error)
	// PutUnplanned grava uma imprevista: mustExist=false exige que não
	// exista (criação); true exige que exista (ajuste), senão
	// ErrOccurrenceNotFound.
	PutUnplanned(ctx context.Context, occ Occurrence, mustExist bool) error
	// DeleteUnplanned apaga uma imprevista; ErrOccurrenceNotFound se não existe.
	DeleteUnplanned(ctx context.Context, taskID, due string) error
	// ListUnplannedByCategory devolve todas as imprevistas da categoria.
	ListUnplannedByCategory(ctx context.Context, categoryID string) ([]Occurrence, error)
	// ListDoneBetween devolve as feitas (kind = done) com resolved_date em
	// [from, to], em qualquer ordem.
	ListDoneBetween(ctx context.Context, from, to Date) ([]Occurrence, error)
	// Commit grava task e, conforme deleteOcc, grava ou apaga occ.
	// tasks.ErrConflict se a versão da tarefa mudou ou ela foi excluída.
	Commit(ctx context.Context, task tasks.Task, prevVersion int, occ Occurrence, deleteOcc bool) error
}

// MemoryStore é o fake dos testes; usa o tasks.MemoryRepository para a
// parte da tarefa.
type MemoryStore struct {
	mu    sync.Mutex
	tasks *tasks.MemoryRepository
	occs  map[string]Occurrence // task_id|due_date
}

func NewMemoryStore(repo *tasks.MemoryRepository) *MemoryStore {
	return &MemoryStore{tasks: repo, occs: map[string]Occurrence{}}
}

func occKey(taskID, due string) string { return taskID + "|" + due }

func (m *MemoryStore) ListOccurrences(_ context.Context, taskID, after string) ([]Occurrence, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []Occurrence
	for _, o := range m.occs {
		if o.TaskID == taskID && o.DueDate > after {
			out = append(out, o)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].DueDate < out[j].DueDate })
	return out, nil
}

func (m *MemoryStore) GetOccurrence(_ context.Context, taskID, due string) (Occurrence, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	o, ok := m.occs[occKey(taskID, due)]
	return o, ok, nil
}

func (m *MemoryStore) ListResolvedOn(_ context.Context, date string) ([]Occurrence, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []Occurrence
	for _, o := range m.occs {
		if o.ResolvedDate == date {
			out = append(out, o)
		}
	}
	return out, nil
}

func (m *MemoryStore) ListDoneBetween(_ context.Context, from, to Date) ([]Occurrence, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []Occurrence
	for _, o := range m.occs {
		if o.Kind == KindDone && inRange(o, from, to) {
			out = append(out, o)
		}
	}
	return out, nil
}

// historyLess ordena como o history-index com ScanIndexForward=false.
func historyLess(a, b Occurrence) bool {
	if a.ResolvedAt != b.ResolvedAt {
		return a.ResolvedAt > b.ResolvedAt
	}
	if a.TaskID != b.TaskID {
		return a.TaskID > b.TaskID
	}
	return a.DueDate > b.DueDate
}

func (m *MemoryStore) ListUnplannedByCategory(_ context.Context, categoryID string) ([]Occurrence, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []Occurrence
	for _, o := range m.occs {
		if o.Unplanned && o.CategoryID == categoryID {
			out = append(out, o)
		}
	}
	return out, nil
}

func (m *MemoryStore) ListHistory(_ context.Context, f HistoryFilter, cursor string, limit int) ([]Occurrence, string, error) {
	after, err := decodeCursor(cursor)
	if err != nil {
		return nil, "", err
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	var all []Occurrence
	for _, o := range m.occs {
		if o.Kind == KindDone {
			all = append(all, o)
		}
	}
	sort.Slice(all, func(i, j int) bool { return historyLess(all[i], all[j]) })
	var out []Occurrence
	for i, o := range all {
		if after != nil && !historyLess(Occurrence{ResolvedAt: after["resolved_at"], TaskID: after["task_id"], DueDate: after["due_date"]}, o) {
			continue
		}
		if !f.match(o) {
			continue
		}
		out = append(out, o)
		if len(out) == limit {
			if i == len(all)-1 {
				return out, "", nil
			}
			return out, encodeCursor(cursorOf(o)), nil
		}
	}
	return out, "", nil
}

func (m *MemoryStore) PutUnplanned(_ context.Context, occ Occurrence, mustExist bool) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	_, has := m.occs[occKey(occ.TaskID, occ.DueDate)]
	if mustExist && !has {
		return ErrOccurrenceNotFound
	}
	if !mustExist && has {
		return errUnplannedExists
	}
	m.occs[occKey(occ.TaskID, occ.DueDate)] = occ
	return nil
}

func (m *MemoryStore) DeleteUnplanned(_ context.Context, taskID, due string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, has := m.occs[occKey(taskID, due)]; !has {
		return ErrOccurrenceNotFound
	}
	delete(m.occs, occKey(taskID, due))
	return nil
}

func (m *MemoryStore) Commit(ctx context.Context, task tasks.Task, prevVersion int, occ Occurrence, deleteOcc bool) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if err := m.tasks.Update(ctx, task, prevVersion); err != nil {
		if err == tasks.ErrNotFound {
			return tasks.ErrConflict
		}
		return err
	}
	if deleteOcc {
		delete(m.occs, occKey(occ.TaskID, occ.DueDate))
	} else {
		m.occs[occKey(occ.TaskID, occ.DueDate)] = occ
	}
	return nil
}
