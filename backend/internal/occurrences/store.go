package occurrences

import (
	"context"
	"encoding/json"
	"slices"
	"sort"
	"sync"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

// Kind é a chave (esparsa) do history-index: as feitas e as imprevistas
// pendentes.
const (
	KindDone = "done"
	KindOpen = "open"
)

const (
	StatusPending   = "pending" // gravado só na imprevista; na tarefa, só nas respostas
	StatusDelegated = "delegated"
	StatusDone      = "done"
	StatusSkipped   = "skipped"
	// StatusPlanned e StatusGhost são as ocorrências futuras gravadas (sem
	// estado, derivadas da regra): a concreta e a fantasma.
	StatusPlanned = "planned"
	StatusGhost   = "ghost"
)

// Occurrence é o registro de uma ocorrência com estado (delegada, feita,
// pulada), uma ocorrência futura gravada (planned, ghost) ou uma tarefa
// imprevista (pendente ou feita). A pendente de uma tarefa até hoje não tem
// registro: sai da série.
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
	// ResolvedAt é RFC3339. Na imprevista pendente é a data prevista, porque
	// o history-index exige o campo; não sai no JSON.
	ResolvedAt string `json:"resolved_at,omitempty" dynamodbav:"resolved_at,omitempty"`

	// Kind = "done" enquanto a ocorrência está feita e "open" na imprevista
	// pendente: é a chave (esparsa) do history-index.
	Kind string `json:"-" dynamodbav:"kind,omitempty"`

	// Unplanned marca a tarefa imprevista: um afazer avulso, sem tarefa
	// (task_id = "unplanned:<uuid>").
	Unplanned bool `json:"unplanned,omitempty" dynamodbav:"unplanned,omitempty"`
	// ExpectedDuration só na imprevista (a tarefa cadastrada usa a da tarefa).
	ExpectedDuration int `json:"expected_duration,omitempty" dynamodbav:"expected_duration,omitempty"`
	// CategoryID só na imprevista (a tarefa cadastrada usa a da tarefa).
	CategoryID string `json:"category_id,omitempty" dynamodbav:"category_id,omitempty"`

	// Prev guarda o estado anterior para o Desfazer.
	Prev *Snapshot `json:"-" dynamodbav:"prev,omitempty"`

	// GeneratedAt (RFC3339): quando a ocorrência futura foi gravada.
	GeneratedAt string `json:"-" dynamodbav:"generated_at,omitempty"`
}

// MarshalJSON esconde o resolved_at da imprevista pendente: ali ele é só a
// chave do history-index.
func (o Occurrence) MarshalJSON() ([]byte, error) {
	if o.Kind == KindOpen {
		o.ResolvedAt = ""
	}
	type plain Occurrence
	return json.Marshal(plain(o))
}

func (o Occurrence) resolved() bool { return o.Status == StatusDone || o.Status == StatusSkipped }

// derived diz se é uma ocorrência futura gravada, refeita a qualquer momento.
func (o Occurrence) derived() bool { return o.Status == StatusPlanned || o.Status == StatusGhost }

// Change é uma escrita de ocorrência numa transação: grava Occ ou, com
// Delete, apaga a chave dela.
type Change struct {
	Occ    Occurrence
	Delete bool
}

// Snapshot é o estado antes de uma resolução.
type Snapshot struct {
	OccStatus          string `dynamodbav:"occ_status,omitempty"` // "" = pendente sem registro
	OccAssignee        string `dynamodbav:"occ_assignee,omitempty"`
	TaskAssignee       string `dynamodbav:"task_assignee"`
	TaskSettledThrough string `dynamodbav:"task_settled_through,omitempty"`
	TaskNextDue        string `dynamodbav:"task_next_due,omitempty"`
	TaskLastResolved   string `dynamodbav:"task_last_resolved,omitempty"`
	TaskTurnSynced     string `dynamodbav:"task_turn_synced,omitempty"`
}

// Store guarda os registros de ocorrência. Commit é atômico: grava a tarefa
// (se a versão ainda é prevVersion) e as ocorrências juntas.
type Store interface {
	// ListOccurrences devolve as ocorrências da tarefa com due_date > after
	// ("" = todas), em ordem de data.
	ListOccurrences(ctx context.Context, taskID, after string) ([]Occurrence, error)
	GetOccurrence(ctx context.Context, taskID, due string) (Occurrence, bool, error)
	// ListBetween devolve as ocorrências da tarefa com due_date em [from, to].
	ListBetween(ctx context.Context, taskID, from, to string) ([]Occurrence, error)
	// OccurrencesOn devolve, numa data, as ocorrências das tarefas (as que
	// existem).
	OccurrencesOn(ctx context.Context, due string, taskIDs []string) ([]Occurrence, error)
	// PutFuture grava ocorrências futuras (planned, ghost) sem nunca
	// sobrescrever um registro com estado. Devolve quantas gravou.
	PutFuture(ctx context.Context, items []Occurrence) (int, error)
	// DeleteWithStatus apaga as ocorrências que ainda estão num dos status.
	// Devolve quantas apagou.
	DeleteWithStatus(ctx context.Context, items []Occurrence, statuses ...string) (int, error)
	// ListResolvedOn devolve as resolvidas (feitas ou puladas) na data.
	ListResolvedOn(ctx context.Context, date string) ([]Occurrence, error)
	// ListHistory devolve até limit feitas (kind = done), mais recentes
	// primeiro, com o filtro f. cursor/next = posição opaca ("" =
	// início/fim); ErrInvalidCursor se não decodifica.
	ListHistory(ctx context.Context, f HistoryFilter, cursor string, limit int) ([]Occurrence, string, error)
	// PutUnplanned grava uma imprevista. prev nil = criação: não pode
	// existir. Senão, só grava se o registro ainda está como prev (status,
	// responsável, tempo e categoria); tasks.ErrConflict se mudou ou sumiu.
	PutUnplanned(ctx context.Context, occ Occurrence, prev *Occurrence) error
	// ListOpenUnplanned devolve as imprevistas pendentes com due_date em
	// [from, to] (from "" = sem limite).
	ListOpenUnplanned(ctx context.Context, from, to string) ([]Occurrence, error)
	// DeleteUnplanned apaga uma imprevista que ainda está em status;
	// tasks.ErrConflict se mudou, ErrOccurrenceNotFound se não existe.
	DeleteUnplanned(ctx context.Context, taskID, due, status string) error
	// ListUnplannedByCategory devolve as imprevistas da categoria, feitas e
	// pendentes.
	ListUnplannedByCategory(ctx context.Context, categoryID string) ([]Occurrence, error)
	// ListDoneBetween devolve as feitas (kind = done) com resolved_date em
	// [from, to], em qualquer ordem.
	ListDoneBetween(ctx context.Context, from, to Date) ([]Occurrence, error)
	// Commit grava task e aplica as mudanças de ocorrência.
	// tasks.ErrConflict se a versão da tarefa mudou ou ela foi excluída.
	Commit(ctx context.Context, task tasks.Task, prevVersion int, changes ...Change) error
}

// MemoryStore é o fake dos testes; usa o tasks.MemoryRepository para a
// parte da tarefa.
type MemoryStore struct {
	mu    sync.Mutex
	tasks *tasks.MemoryRepository
	occs  map[string]Occurrence // task_id|due_date
	// failFuture faz PutFuture e DeleteWithStatus falharem (testes).
	failFuture error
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

func (m *MemoryStore) ListBetween(_ context.Context, taskID, from, to string) ([]Occurrence, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []Occurrence
	for _, o := range m.occs {
		if o.TaskID == taskID && o.DueDate >= from && o.DueDate <= to {
			out = append(out, o)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].DueDate < out[j].DueDate })
	return out, nil
}

func (m *MemoryStore) OccurrencesOn(_ context.Context, due string, taskIDs []string) ([]Occurrence, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []Occurrence
	for _, id := range taskIDs {
		if o, ok := m.occs[occKey(id, due)]; ok {
			out = append(out, o)
		}
	}
	return out, nil
}

func (m *MemoryStore) PutFuture(_ context.Context, items []Occurrence) (int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.failFuture != nil {
		return 0, m.failFuture
	}
	n := 0
	for _, o := range items {
		k := occKey(o.TaskID, o.DueDate)
		if cur, has := m.occs[k]; has && !cur.derived() {
			continue
		}
		m.occs[k] = o
		n++
	}
	return n, nil
}

func (m *MemoryStore) DeleteWithStatus(_ context.Context, items []Occurrence, statuses ...string) (int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.failFuture != nil {
		return 0, m.failFuture
	}
	n := 0
	for _, o := range items {
		k := occKey(o.TaskID, o.DueDate)
		if cur, has := m.occs[k]; has && slices.Contains(statuses, cur.Status) {
			delete(m.occs, k)
			n++
		}
	}
	return n, nil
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

func (m *MemoryStore) PutUnplanned(_ context.Context, occ Occurrence, prev *Occurrence) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	cur, has := m.occs[occKey(occ.TaskID, occ.DueDate)]
	if prev == nil && has {
		return errUnplannedExists
	}
	if prev != nil && (!has || cur.Status != prev.Status || cur.Assignee != prev.Assignee ||
		cur.Duration != prev.Duration || cur.CategoryID != prev.CategoryID) {
		return tasks.ErrConflict
	}
	m.occs[occKey(occ.TaskID, occ.DueDate)] = occ
	return nil
}

func (m *MemoryStore) ListOpenUnplanned(_ context.Context, from, to string) ([]Occurrence, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []Occurrence
	for _, o := range m.occs {
		if o.Kind == KindOpen && o.DueDate >= from && o.DueDate <= to {
			out = append(out, o)
		}
	}
	return out, nil
}

func (m *MemoryStore) DeleteUnplanned(_ context.Context, taskID, due, status string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	cur, has := m.occs[occKey(taskID, due)]
	if !has {
		return ErrOccurrenceNotFound
	}
	if cur.Status != status {
		return tasks.ErrConflict
	}
	delete(m.occs, occKey(taskID, due))
	return nil
}

func (m *MemoryStore) Commit(ctx context.Context, task tasks.Task, prevVersion int, changes ...Change) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if err := m.tasks.Update(ctx, task, prevVersion); err != nil {
		if err == tasks.ErrNotFound {
			return tasks.ErrConflict
		}
		return err
	}
	for _, c := range changes {
		if c.Delete {
			delete(m.occs, occKey(c.Occ.TaskID, c.Occ.DueDate))
		} else {
			m.occs[occKey(c.Occ.TaskID, c.Occ.DueDate)] = c.Occ
		}
	}
	return nil
}
