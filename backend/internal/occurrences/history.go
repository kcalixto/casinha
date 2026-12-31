package occurrences

import (
	"cmp"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"slices"
)

// HistoryIndex é o GSI esparso das feitas e das imprevistas pendentes: hash
// kind, range resolved_at.
const HistoryIndex = "history-index"

const DefaultPageSize = 30

var ErrInvalidCursor = errors.New("cursor inválido")

// cursorKeys são os atributos da chave do history-index (tabela + índice).
var cursorKeys = []string{"kind", "resolved_at", "task_id", "due_date"}

func encodeCursor(key map[string]string) string {
	if len(key) == 0 {
		return ""
	}
	b, _ := json.Marshal(key)
	return base64.RawURLEncoding.EncodeToString(b)
}

func decodeCursor(c string) (map[string]string, error) {
	if c == "" {
		return nil, nil
	}
	b, err := base64.RawURLEncoding.DecodeString(c)
	if err != nil {
		return nil, ErrInvalidCursor
	}
	var key map[string]string
	if err := json.Unmarshal(b, &key); err != nil || len(key) != len(cursorKeys) {
		return nil, ErrInvalidCursor
	}
	for _, k := range cursorKeys {
		if key[k] == "" {
			return nil, ErrInvalidCursor
		}
	}
	if key["kind"] != KindDone {
		return nil, ErrInvalidCursor
	}
	return key, nil
}

func cursorOf(o Occurrence) map[string]string {
	return map[string]string{"kind": KindDone, "resolved_at": o.ResolvedAt, "task_id": o.TaskID, "due_date": o.DueDate}
}

// HistoryItem é uma feita no histórico.
type HistoryItem struct {
	TaskID       string `json:"task_id"`
	DueDate      string `json:"due_date"`
	Title        string `json:"title"`
	Effort       string `json:"effort"`
	Assignee     string `json:"assignee"`
	DoneBy       string `json:"done_by"`
	Duration     int    `json:"duration"`
	ResolvedDate string `json:"resolved_date"`
	ResolvedAt   string `json:"resolved_at"`
	// TaskActive é falso se a tarefa foi excluída (sem ações). A imprevista
	// não tem tarefa e sempre tem ações.
	TaskActive bool `json:"task_active"`
	Unplanned  bool `json:"unplanned,omitempty"`
	// CategoryID: a categoria atual da tarefa (mesmo excluída) ou a da imprevista.
	CategoryID string `json:"category_id,omitempty"`
}

// NoCategory, em HistoryFilter.Categories, são as feitas sem categoria.
const NoCategory = "-"

// HistoryFilter filtra o histórico: By por quem fez ("" = todos) ou só as
// imprevistas, somado às categorias (nenhuma = todas).
type HistoryFilter struct {
	By         string
	Unplanned  bool
	Categories []string

	// categoryOf é a categoria da feita, preenchida pelo Service: ela mora na
	// tarefa, e o Store só vê a ocorrência.
	categoryOf func(Occurrence) string
}

func (f HistoryFilter) match(o Occurrence) bool {
	return (f.By == "" || o.DoneBy == f.By) && (!f.Unplanned || o.Unplanned) &&
		(len(f.Categories) == 0 || slices.Contains(f.Categories, cmp.Or(f.categoryOf(o), NoCategory)))
}

// History lista as feitas, da mais recente para a mais antiga, com o filtro
// f. Devolve o cursor da próxima página ("" = fim).
func (s *Service) History(ctx context.Context, f HistoryFilter, cursor string) ([]HistoryItem, string, error) {
	size := s.PageSize
	if size <= 0 {
		size = DefaultPageSize
	}
	list, err := s.Tasks.ListAll(ctx)
	if err != nil {
		return nil, "", err
	}
	active := make(map[string]bool, len(list))
	category := make(map[string]string, len(list))
	for _, t := range list {
		active[t.ID] = t.DeletedAt == ""
		category[t.ID] = t.CategoryID
	}
	f.categoryOf = func(o Occurrence) string {
		if o.Unplanned {
			return o.CategoryID
		}
		return category[o.TaskID]
	}
	occs, next, err := s.Store.ListHistory(ctx, f, cursor, size)
	if err != nil {
		return nil, "", err
	}
	items := make([]HistoryItem, 0, len(occs))
	for _, o := range occs {
		items = append(items, HistoryItem{CategoryID: f.categoryOf(o),
			TaskID: o.TaskID, DueDate: o.DueDate, Title: o.Title, Effort: o.Effort, Assignee: o.Assignee,
			DoneBy: o.DoneBy, Duration: o.Duration, ResolvedDate: o.ResolvedDate, ResolvedAt: o.ResolvedAt,
			TaskActive: active[o.TaskID] || o.Unplanned, Unplanned: o.Unplanned,
		})
	}
	return items, next, nil
}
