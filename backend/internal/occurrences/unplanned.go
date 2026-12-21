package occurrences

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

// UnplannedPrefix abre o task_id das tarefas imprevistas.
const UnplannedPrefix = "unplanned:"

var errUnplannedExists = errors.New("imprevista já existe")

// IsUnplanned diz se o task_id é de uma tarefa imprevista.
func IsUnplanned(taskID string) bool { return strings.HasPrefix(taskID, UnplannedPrefix) }

// UnplannedInput é o corpo do POST /unplanned.
type UnplannedInput struct {
	Title    string `json:"title"`
	Date     string `json:"date"` // YYYY-MM-DD, hoje ou antes
	Duration int    `json:"duration"`
	Effort   string `json:"effort"`
	DoneBy   string `json:"done_by"`
}

// CreateUnplanned registra uma tarefa imprevista: uma feita avulsa, sem
// tarefa, que conta horas e aparece no histórico. by é quem registrou.
// Erros de validação vêm como tasks.FieldErrors.
func (s *Service) CreateUnplanned(ctx context.Context, id string, in UnplannedInput, by string) (Occurrence, error) {
	fe := tasks.FieldErrors{}
	title, msg := tasks.CheckTitle(in.Title)
	if msg != "" {
		fe["title"] = msg
	}
	now, today := s.now(), s.today()
	date, err := ParseDate(in.Date)
	switch {
	case err != nil:
		fe["date"] = "Escolha a data."
	case date.After(today):
		fe["date"] = "A data não pode ser no futuro."
	}
	if !validDuration(in.Duration) {
		fe["duration"] = "A duração vai de 1 a 240 minutos."
	}
	if !slices.Contains([]string{tasks.EffortLight, tasks.EffortMedium, tasks.EffortHeavy}, in.Effort) {
		fe["effort"] = "Escolha o esforço."
	}
	if !slices.Contains(s.Aliases, in.DoneBy) {
		fe["done_by"] = "Escolha quem fez."
	}
	if len(fe) > 0 {
		return Occurrence{}, fe
	}
	// a hora do registro no dia escolhido: ordena o histórico dentro do dia
	resolvedAt := time.Date(date.Year(), time.Month(date.Month()), date.Day(), now.Hour(), now.Minute(), now.Second(), 0, s.Loc)
	occ := Occurrence{
		TaskID: UnplannedPrefix + id, DueDate: date.String(), Status: StatusDone,
		Assignee: in.DoneBy, DoneBy: in.DoneBy, Duration: in.Duration, Effort: in.Effort, Title: title,
		ResolvedBy: by, ResolvedDate: date.String(), ResolvedAt: resolvedAt.Format(time.RFC3339),
		Kind: KindDone, Unplanned: true,
	}
	return occ, s.Store.PutUnplanned(ctx, occ, false)
}

func (s *Service) loadUnplanned(ctx context.Context, taskID, due string) (Occurrence, error) {
	occ, has, err := s.Store.GetOccurrence(ctx, taskID, due)
	if err != nil {
		return Occurrence{}, err
	}
	if !has || !occ.Unplanned {
		return Occurrence{}, ErrOccurrenceNotFound
	}
	return occ, nil
}

func (s *Service) adjustUnplanned(ctx context.Context, taskID, due string, duration int) (Occurrence, error) {
	occ, err := s.loadUnplanned(ctx, taskID, due)
	if err != nil {
		return Occurrence{}, err
	}
	occ.Duration = duration
	return occ, s.Store.PutUnplanned(ctx, occ, true)
}

// undoUnplanned apaga o registro: a imprevista não tem estado anterior.
func (s *Service) undoUnplanned(ctx context.Context, taskID, due string) (Occurrence, error) {
	occ, err := s.loadUnplanned(ctx, taskID, due)
	if err != nil {
		return Occurrence{}, err
	}
	return occ, s.Store.DeleteUnplanned(ctx, taskID, due)
}

func unplannedItem(o Occurrence) Item {
	return Item{TaskID: o.TaskID, DueDate: o.DueDate, Title: o.Title, Effort: o.Effort, Assignee: o.DoneBy,
		Status: StatusDone, DoneBy: o.DoneBy, Duration: o.Duration, Unplanned: true}
}
